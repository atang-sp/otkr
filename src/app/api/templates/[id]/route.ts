import { NextResponse } from 'next/server';
import { requestClient } from '@/lib/supabase/request';
import { getBottleTemplate, saveBottleTemplate, archiveBottleTemplate, failure } from '@otkr/api';
type Context = { params: Promise<{ id: string }> };
export async function GET(req: Request, context: Context) {
  try { return NextResponse.json(await getBottleTemplate(await requestClient(req), (await context.params).id)); }
  catch (error) { return NextResponse.json(failure(error), { status: 404 }); }
}
export async function PUT(req: Request, context: Context) {
  try { return NextResponse.json(await saveBottleTemplate(await requestClient(req), await req.json(), (await context.params).id)); }
  catch (error) { const result = failure(error); return NextResponse.json(result, { status: result.code === 'unauthorized' ? 401 : result.code === 'forbidden' ? 403 : 400 }); }
}
export async function DELETE(req: Request, context: Context) {
  try { await archiveBottleTemplate(await requestClient(req), (await context.params).id); return NextResponse.json({ success: true }); }
  catch (error) { const result = failure(error); return NextResponse.json(result, { status: result.code === 'unauthorized' ? 401 : result.code === 'forbidden' ? 403 : 400 }); }
}
