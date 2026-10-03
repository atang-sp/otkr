import { failure } from '@otkr/api';
import { requestClient } from '@/lib/supabase/request';
import { publishPost } from '@/lib/user-operations';
import { revalidatePath } from 'next/cache';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const data = await publishPost(await requestClient(request), await request.formData());
    revalidatePath('/', 'layout');
    return Response.json({ data });
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: result.code === 'unauthorized' ? 401 : result.code === 'forbidden' ? 403 : result.code === 'validation' ? 400 : 409 });
  }
}
