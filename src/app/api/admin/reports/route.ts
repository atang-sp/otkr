import { failure } from '@otkr/api';
import { loadReports, updateReportStatus } from '@otkr/api';
import { requestClient } from '@/lib/supabase/request';

export const runtime = 'nodejs';

async function requireAdmin(client: Awaited<ReturnType<typeof requestClient>>) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Unauthorized');
  const { data: profile } = await client.from('profiles').select('role').eq('id', user.id).single();
  if (profile?.role !== 'admin') throw new Error('Forbidden: admin access required');
  return user;
}

export async function GET(request: Request) {
  try {
    const client = await requestClient(request);
    await requireAdmin(client);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || undefined;
    const beforeId = url.searchParams.get('before_id');
    const beforeTime = url.searchParams.get('before_time');
    const before = beforeId && beforeTime ? { id: beforeId, created_at: beforeTime } : undefined;
    const result = await loadReports(client, { status, before });
    return Response.json(result);
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: 403 });
  }
}

export async function PATCH(request: Request) {
  try {
    const client = await requestClient(request);
    await requireAdmin(client);
    const { reportId, status } = await request.json();
    if (!reportId || !['reviewed', 'resolved', 'rejected'].includes(status)) {
      return Response.json({ error: 'Invalid parameters' }, { status: 400 });
    }
    await updateReportStatus(client, reportId, status);
    return Response.json({ success: true });
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: 403 });
  }
}
