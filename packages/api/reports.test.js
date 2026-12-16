import { expect, test } from 'bun:test';
import {
  allowedModerationActions,
  checkIsAdmin,
  loadReports,
  submitReport,
  updateReportStatus,
  validateModerationResolution,
} from './reports';
import { GET as getAdminReports, PATCH as patchAdminReports } from '../../src/app/api/admin/reports/route';

function mockAdminClient({ isAdmin = true, rpcImpl } = {}) {
  const calls = [];
  return {
    calls,
    client: {
      auth: {
        getUser: async () => ({ data: { user: { id: 'admin-1' } }, error: null }),
      },
      rpc: async (fn, args) => {
        calls.push({ fn, args });
        if (fn === 'is_admin') return { data: isAdmin, error: null };
        if (rpcImpl) return rpcImpl(fn, args);
        return { data: [], error: null };
      },
    },
  };
}

test('loadReports forwards status/targetType filters and cursor pagination', async () => {
  const row1 = {
    id: '11111111-1111-4111-8111-111111111111',
    reporter_id: '22222222-2222-4222-8222-222222222222',
    reporter_username: 'alice',
    reporter_avatar_url: null,
    target_type: 'ask',
    target_id: '33333333-3333-4333-8333-333333333333',
    reason: 'harassment',
    details: null,
    status: 'pending',
    resolution_action: null,
    resolution_note: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: '2026-11-29T10:00:00Z',
    updated_at: '2026-11-29T10:00:00Z',
    target_exists: true,
    target_title: null,
    target_preview: 'secret message',
    target_author_id: null,
    target_author_username: null,
    target_context_id: null,
    target_status: 'PENDING',
    target_is_anonymous: true,
  };
  const extra = { ...row1, id: '11111111-1111-4111-8111-111111111112' };

  const { client, calls } = mockAdminClient({
    rpcImpl: async () => ({ data: [row1, extra], error: null }),
  });

  const res = await loadReports(client, {
    status: 'pending',
    targetType: 'ask',
    size: 1,
    before: { id: '11111111-1111-4111-8111-111111111199', created_at: '2026-11-29T11:00:00Z' },
  });

  expect(res.reports).toEqual([row1]);
  expect(res.hasMore).toBe(true);
  expect(res.cursor).toEqual({ id: row1.id, created_at: row1.created_at });
  expect(calls[0]).toEqual({
    fn: 'admin_list_reports',
    args: {
      p_status: 'pending',
      p_target_type: 'ask',
      p_limit: 2,
      p_before_time: '2026-11-29T11:00:00Z',
      p_before_id: '11111111-1111-4111-8111-111111111199',
    },
  });
});

test('loadReports rejects invalid filters and maps 42501 to forbidden', async () => {
  const { client } = mockAdminClient({
    rpcImpl: async () => ({ data: null, error: { code: '42501', message: 'Forbidden' } }),
  });

  await expect(loadReports(client, { status: 'invalid' })).rejects.toMatchObject({ code: 'validation' });
  await expect(loadReports(client, { targetType: 'invalid' })).rejects.toMatchObject({ code: 'validation' });
  await expect(loadReports(client, { status: 'pending' })).rejects.toMatchObject({ code: 'forbidden' });
});

test('validateModerationResolution and updateReportStatus enforce action compatibility and note bounds', async () => {
  expect(validateModerationResolution('reviewed')).toEqual({
    status: 'reviewed',
    action: 'mark_reviewed',
    note: null,
  });
  expect(validateModerationResolution('rejected')).toEqual({
    status: 'rejected',
    action: 'dismiss',
    note: null,
  });
  expect(() => validateModerationResolution('reviewed', 'delete_post')).toThrow('Invalid moderation action');
  expect(() => validateModerationResolution('resolved', 'dismiss')).toThrow('Invalid moderation action');
  expect(() => validateModerationResolution('resolved', 'resolve_only', 'a'.repeat(1001))).toThrow('1000');

  expect(allowedModerationActions('ask')).toEqual(['resolve_only', 'block_ask_sender', 'ban_user']);
  expect(allowedModerationActions('bottle_template')).toEqual(['resolve_only', 'archive_template', 'ban_user']);

  const { client, calls } = mockAdminClient({
    rpcImpl: async () => ({
      data: {
        report_id: '11111111-1111-4111-8111-111111111111',
        status: 'resolved',
        action: 'delete_post',
        target_type: 'post',
        target_id: '22222222-2222-4222-8222-222222222222',
        executed: true,
      },
      error: null,
    }),
  });

  const resolution = await updateReportStatus(
    client,
    '11111111-1111-4111-8111-111111111111',
    'resolved',
    { action: 'delete_post', note: '  removed spam  ' },
  );
  expect(resolution.executed).toBe(true);
  expect(calls[0]).toEqual({
    fn: 'admin_resolve_report',
    args: {
      p_report_id: '11111111-1111-4111-8111-111111111111',
      p_status: 'resolved',
      p_action: 'delete_post',
      p_note: 'removed spam',
    },
  });
});

test('checkIsAdmin returns false on non-admin or RPC error', async () => {
  expect(await checkIsAdmin(mockAdminClient({ isAdmin: true }).client)).toBe(true);
  expect(await checkIsAdmin(mockAdminClient({ isAdmin: false }).client)).toBe(false);
  const broken = { rpc: async () => ({ data: null, error: { message: 'boom' } }) };
  expect(await checkIsAdmin(broken)).toBe(false);
});

test('submitReport validates authentication and reason', async () => {
  const unauth = { auth: { getUser: async () => ({ data: { user: null } }) } };
  await expect(submitReport(unauth, 'post', 'id', 'Spam')).rejects.toMatchObject({ code: 'unauthorized' });

  const authed = { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } };
  await expect(submitReport(authed, 'post', 'id', '   ')).rejects.toMatchObject({ code: 'validation' });
});

test('submitReport stores the selected target type and rejects duplicate pending reports', async () => {
  const calls = [];
  function mockClient(existing = null) {
    return {
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'reporter-1' } } }, error: null }),
      },
      from(table) {
        expect(table).toBe('reports');
        return {
          select() {
            return {
              eq() { return this; },
              maybeSingle: async () => ({ data: existing, error: null }),
            };
          },
          insert: async (row) => { calls.push(row); return { error: null }; },
        };
      },
    };
  }
  await submitReport(mockClient(), 'comment', 'comment-1', '  Harassment ');
  await submitReport(mockClient(), 'user', 'user-1', 'Spam');
  expect(calls).toEqual([
    expect.objectContaining({ reporter_id: 'reporter-1', target_type: 'comment', target_id: 'comment-1', reason: 'Harassment' }),
    expect.objectContaining({ reporter_id: 'reporter-1', target_type: 'user', target_id: 'user-1', reason: 'Spam' }),
  ]);
  await expect(submitReport(mockClient({ id: 'existing' }), 'comment', 'comment-1', 'Harassment'))
    .rejects.toMatchObject({ code: 'validation', message: 'You have already reported this.' });
});

test('Next.js /api/admin/reports rejects unauthenticated requests cleanly', async () => {
  const getRes = await getAdminReports(new Request('https://app.example/api/admin/reports'));
  expect(getRes.status).toBe(401);

  const patchRes = await patchAdminReports(new Request('https://app.example/api/admin/reports', {
    method: 'PATCH',
    body: JSON.stringify({ reportId: '11111111-1111-4111-8111-111111111111', status: 'resolved' }),
  }));
  expect(patchRes.status).toBe(401);
});
