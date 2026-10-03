import { failure } from '@otkr/api';
import { requestClient } from '@/lib/supabase/request';
import { removePost } from '@/lib/user-operations';
import { revalidatePath } from 'next/cache';

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const data = await removePost(await requestClient(request), (await params).id);
    revalidatePath('/', 'layout');
    return Response.json({ data });
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: result.code === 'unauthorized' ? 401 : result.code === 'forbidden' ? 403 : 409 });
  }
}
