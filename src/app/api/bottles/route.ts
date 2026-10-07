import { NextResponse } from 'next/server';
import { requestClient } from '@/lib/supabase/request';
import { BusinessError, saveUserBottle, failure } from '@otkr/api';
export async function POST(req: Request) {
  try {
    const client = await requestClient(req);
    const { data: { user } } = await client.auth.getUser();
    if (!user) throw new BusinessError('unauthorized', 'Please sign in again.');
    const body = await req.json();
    return NextResponse.json(await saveUserBottle(client, user.id, body.templateId, body.answers, body.color ?? '#FF69B4'));
  } catch (error) { const result = failure(error); return NextResponse.json(result, { status: result.code === 'unauthorized' ? 401 : result.code === 'forbidden' ? 403 : 400 }); }
}
