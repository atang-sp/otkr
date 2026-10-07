import { NextResponse } from 'next/server';
import { requestClient } from '@/lib/supabase/request';
import { saveBottleTemplate, failure } from '@otkr/api';
export async function POST(req: Request) {
  try { return NextResponse.json(await saveBottleTemplate(await requestClient(req), await req.json()), { status: 201 }); }
  catch (error) { const result = failure(error); return NextResponse.json(result, { status: result.code === 'unauthorized' ? 401 : result.code === 'forbidden' ? 403 : 400 }); }
}
