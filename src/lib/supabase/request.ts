import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@otkr/types';
import { BusinessError } from '@otkr/api';
import { createClient } from './server';

/** Bearer requests never fall back to the browser's cookie identity. */
export async function requestClient(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization) {
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) throw new BusinessError('forbidden', 'Invalid request origin.');
    return createClient();
  }
  if (!/^Bearer [^\s]+$/i.test(authorization)) throw new BusinessError('unauthorized', 'Invalid login session.');
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
