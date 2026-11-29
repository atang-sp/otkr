import { BusinessError, failure, loadReports, updateReportStatus, type ModerationAction } from '@otkr/api';
import { requestClient } from '@/lib/supabase/request';

export const runtime = 'nodejs';

function httpStatusForError(code: BusinessError['code']): number {
  switch (code) {
    case 'unauthorized':
      return 401;
    case 'forbidden':
      return 403;
    case 'validation':
      return 400;
    case 'not_found':
      return 404;
    case 'conflict':
      return 409;
    default:
      return 500;
  }
}

async function requireAdmin(client: Awaited<ReturnType<typeof requestClient>>) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  const { data: isAdmin, error } = await client.rpc('is_admin');
  if (error || !isAdmin) throw new BusinessError('forbidden', 'Forbidden: admin access required');
  return user;
}

export async function GET(request: Request) {
  try {
    const client = await requestClient(request);
    await requireAdmin(client);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || undefined;
    const targetType = url.searchParams.get('target_type') || url.searchParams.get('targetType') || undefined;
    const beforeId = url.searchParams.get('before_id');
    const beforeTime = url.searchParams.get('before_time');
    if ((beforeId && !beforeTime) || (!beforeId && beforeTime)) {
      throw new BusinessError('validation', 'Invalid report cursor.');
    }
    const rawSize = url.searchParams.get('size');
    const size = rawSize ? Number(rawSize) : undefined;
    if (rawSize !== null && (!Number.isFinite(size) || (size ?? 0) <= 0)) {
      throw new BusinessError('validation', 'Invalid page size.');
    }
    const before = beforeId && beforeTime ? { id: beforeId, created_at: beforeTime } : undefined;
    const result = await loadReports(client, { status, targetType, before, size });
    return Response.json(result);
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: httpStatusForError(result.code) });
  }
}

export async function PATCH(request: Request) {
  try {
    const client = await requestClient(request);
    await requireAdmin(client);
    let body: { reportId?: unknown; status?: unknown; action?: unknown; note?: unknown };
    try {
      body = await request.json();
    } catch {
      throw new BusinessError('validation', 'Invalid JSON body.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BusinessError('validation', 'Invalid parameters.');
    }
    const reportId = typeof body.reportId === 'string' ? body.reportId : '';
    const status = typeof body.status === 'string' ? body.status : '';
    if (!reportId || !['reviewed', 'resolved', 'rejected'].includes(status)) {
      throw new BusinessError('validation', 'Invalid parameters.');
    }
    const action = typeof body.action === 'string' ? (body.action as ModerationAction) : undefined;
    const note = typeof body.note === 'string' ? body.note : undefined;
    const resolution = await updateReportStatus(
      client,
      reportId,
      status as 'reviewed' | 'resolved' | 'rejected',
      { action, note },
    );
    return Response.json({ success: true, resolution });
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: httpStatusForError(result.code) });
  }
}
