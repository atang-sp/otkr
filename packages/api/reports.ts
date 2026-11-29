import type { Client } from './profile';
import { BusinessError } from './rules';
import type { Database } from '@otkr/types';

export type ReportTargetType = 'post' | 'user' | 'comment' | 'ask' | 'bottle_template';
type ReportRow = Database['public']['Tables']['reports']['Row'];

export async function submitReport(client: Client, targetType: ReportTargetType, targetId: string, reason: string, details?: string) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
  if (!reason.trim()) throw new BusinessError('validation', 'Reason is required.');

  const { data: existing } = await client.from('reports')
    .select('id').eq('reporter_id', user.id).eq('target_type', targetType).eq('target_id', targetId).eq('status', 'pending').maybeSingle();
  if (existing) throw new BusinessError('validation', 'You have already reported this.');

  const { error } = await client.from('reports').insert({
    reporter_id: user.id, target_type: targetType, target_id: targetId,
    reason: reason.trim(), details: details?.trim() || null,
  });
  if (error) throw new BusinessError('database', 'Could not submit report.');
}

export async function loadReports(client: Client, options: { status?: string; before?: { id: string; created_at: string } | null; size?: number } = {}) {
  const size = options.size ?? 30;
  let query = client.from('reports').select('*')
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(size + 1);
  if (options.status) query = query.eq('status', options.status as 'pending' | 'reviewed' | 'resolved' | 'rejected');
  if (options.before) query = query.or(`created_at.lt.${options.before.created_at},and(created_at.eq.${options.before.created_at},id.lt.${options.before.id})`);
  const { data, error } = await query;
  if (error) throw new BusinessError('database', 'Could not load reports.');
  const rows = (data || []).slice(0, size);
  return {
    reports: rows as ReportRow[],
    hasMore: (data?.length ?? 0) > size,
    cursor: rows.length ? { id: rows[rows.length - 1].id, created_at: rows[rows.length - 1].created_at } : null,
  };
}

export async function updateReportStatus(client: Client, reportId: string, status: 'reviewed' | 'resolved' | 'rejected') {
  const { error } = await client.from('reports').update({ status, updated_at: new Date().toISOString() }).eq('id', reportId);
  if (error) throw new BusinessError('database', 'Could not update report.');
}
