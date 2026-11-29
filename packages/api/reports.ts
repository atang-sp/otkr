import type { Client } from './profile';
import { BusinessError } from './rules';
import type { Database } from '@otkr/types';

export const REPORT_STATUSES = ['pending', 'reviewed', 'resolved', 'rejected'] as const;
export const REPORT_TARGET_TYPES = ['post', 'user', 'comment', 'ask', 'bottle_template'] as const;
export const MODERATION_ACTIONS = [
  'mark_reviewed',
  'dismiss',
  'resolve_only',
  'delete_post',
  'delete_comment',
  'archive_template',
  'ban_user',
  'block_ask_sender',
] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];
export type AdminReportItem = Database['public']['Functions']['admin_list_reports']['Returns'][number];

export interface ModerationResolutionResult {
  report_id: string;
  status: 'reviewed' | 'resolved' | 'rejected';
  action: ModerationAction;
  target_type: ReportTargetType;
  target_id: string;
  executed: boolean;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function allowedModerationActions(targetType: ReportTargetType): ModerationAction[] {
  switch (targetType) {
    case 'post':
      return ['resolve_only', 'delete_post', 'ban_user'];
    case 'comment':
      return ['resolve_only', 'delete_comment', 'ban_user'];
    case 'bottle_template':
      return ['resolve_only', 'archive_template', 'ban_user'];
    case 'ask':
      return ['resolve_only', 'block_ask_sender', 'ban_user'];
    case 'user':
      return ['resolve_only', 'ban_user'];
  }
}

export function validateModerationResolution(
  status: unknown,
  action?: unknown,
  note?: unknown,
): {
  status: 'reviewed' | 'resolved' | 'rejected';
  action: ModerationAction;
  note: string | null;
} {
  if (!['reviewed', 'resolved', 'rejected'].includes(String(status))) {
    throw new BusinessError('validation', 'Invalid report status.');
  }
  const normalizedStatus = status as 'reviewed' | 'resolved' | 'rejected';
  const defaultAction: ModerationAction =
    normalizedStatus === 'reviewed'
      ? 'mark_reviewed'
      : normalizedStatus === 'rejected'
        ? 'dismiss'
        : 'resolve_only';
  const normalizedAction = (action == null || action === '' ? defaultAction : String(action)) as ModerationAction;

  if (!MODERATION_ACTIONS.includes(normalizedAction)) {
    throw new BusinessError('validation', 'Invalid moderation action.');
  }
  if (
    (normalizedStatus === 'reviewed' && normalizedAction !== 'mark_reviewed') ||
    (normalizedStatus === 'rejected' && normalizedAction !== 'dismiss') ||
    (normalizedStatus === 'resolved' && ['mark_reviewed', 'dismiss'].includes(normalizedAction))
  ) {
    throw new BusinessError('validation', 'Invalid moderation action.');
  }

  const trimmedNote = typeof note === 'string' ? note.trim() || null : null;
  if (trimmedNote && trimmedNote.length > 1000) {
    throw new BusinessError('validation', 'Moderation note cannot exceed 1000 characters.');
  }

  return { status: normalizedStatus, action: normalizedAction, note: trimmedNote };
}

export async function checkIsAdmin(client: Client): Promise<boolean> {
  const { data, error } = await client.rpc('is_admin');
  return !error && Boolean(data);
}

export async function submitReport(
  client: Client,
  targetType: ReportTargetType,
  targetId: string,
  reason: string,
  details?: string,
) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!reason.trim()) throw new BusinessError('validation', 'Reason is required.');

  const { data: existing } = await client
    .from('reports')
    .select('id')
    .eq('reporter_id', user.id)
    .eq('target_type', targetType)
    .eq('target_id', targetId)
    .eq('status', 'pending')
    .maybeSingle();
  if (existing) throw new BusinessError('validation', 'You have already reported this.');

  const { error } = await client.from('reports').insert({
    reporter_id: user.id,
    target_type: targetType,
    target_id: targetId,
    reason: reason.trim(),
    details: details?.trim() || null,
  });
  if (error) throw new BusinessError('database', 'Could not submit report.');
}

export async function loadReports(
  client: Client,
  options: {
    status?: string;
    targetType?: string;
    before?: { id: string; created_at: string } | null;
    size?: number;
  } = {},
) {
  const size = Math.max(1, Math.min(100, Math.floor(options.size ?? 30)));
  const status = options.status?.trim() || undefined;
  const targetType = options.targetType?.trim() || undefined;

  if (status && !REPORT_STATUSES.includes(status as ReportStatus)) {
    throw new BusinessError('validation', 'Invalid report status.');
  }
  if (targetType && !REPORT_TARGET_TYPES.includes(targetType as ReportTargetType)) {
    throw new BusinessError('validation', 'Invalid report target type.');
  }
  if (options.before && !UUID_PATTERN.test(options.before.id)) {
    throw new BusinessError('validation', 'Invalid report cursor.');
  }

  const { data, error } = await client.rpc('admin_list_reports', {
    p_status: status ?? null,
    p_target_type: targetType ?? null,
    p_limit: size + 1,
    p_before_time: options.before?.created_at ?? null,
    p_before_id: options.before?.id ?? null,
  });

  if (error) {
    if (error.code === '42501') {
      throw new BusinessError('forbidden', 'Forbidden: admin access required');
    }
    if (error.code === '22023') {
      throw new BusinessError('validation', 'Invalid report filter.');
    }
    throw new BusinessError('database', 'Could not load reports.');
  }

  const rows = ((data || []) as AdminReportItem[]).slice(0, size);
  return {
    reports: rows,
    hasMore: (data?.length ?? 0) > size,
    cursor: rows.length ? { id: rows[rows.length - 1].id, created_at: rows[rows.length - 1].created_at } : null,
  };
}

export async function updateReportStatus(
  client: Client,
  reportId: string,
  status: 'reviewed' | 'resolved' | 'rejected',
  options?: { action?: ModerationAction; note?: string | null },
): Promise<ModerationResolutionResult> {
  if (!UUID_PATTERN.test(String(reportId || '').trim())) {
    throw new BusinessError('validation', 'Invalid report ID.');
  }
  const validated = validateModerationResolution(status, options?.action, options?.note);

  const { data, error } = await client.rpc('admin_resolve_report', {
    p_report_id: reportId,
    p_status: validated.status,
    p_action: validated.action,
    p_note: validated.note,
  });

  if (error) {
    if (error.code === '42501') {
      if (error.message?.toLowerCase().includes('administrator')) {
        throw new BusinessError('forbidden', 'Cannot ban an administrator.');
      }
      throw new BusinessError('forbidden', 'Forbidden: admin access required');
    }
    if (error.code === '22023') {
      if (error.message?.toLowerCase().includes('not found')) {
        throw new BusinessError('not_found', 'Report not found.');
      }
      throw new BusinessError('validation', 'Invalid moderation action.');
    }
    throw new BusinessError('database', 'Could not update report.');
  }

  return data as unknown as ModerationResolutionResult;
}
