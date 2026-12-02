import { failure } from '@otkr/api';
import { requestClient } from '@/lib/supabase/request';
import { deleteUnattachedPostMedia, uploadPostMedia } from '@/lib/user-operations';

export const runtime = 'nodejs';

function statusForError(code: string) {
  switch (code) {
    case 'unauthorized': return 401;
    case 'forbidden': return 403;
    case 'validation': return 400;
    case 'conflict': return 409;
    default: return 500;
  }
}

export async function POST(request: Request) {
  try {
    const data = await uploadPostMedia(await requestClient(request), await request.formData());
    return Response.json({ data });
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: statusForError(result.code) });
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const urls = url.searchParams.getAll('url');
    const data = await deleteUnattachedPostMedia(await requestClient(request), urls);
    return Response.json({ data });
  } catch (error) {
    const result = failure(error);
    return Response.json(result, { status: statusForError(result.code) });
  }
}
