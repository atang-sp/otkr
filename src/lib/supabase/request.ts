import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@otkr/types';
import { BusinessError } from '@otkr/api';

/** API-only server: all requests must carry a Bearer token. */
export async function requestClient(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization) throw new BusinessError('unauthorized', 'Authentication required.');
  if (!/^Bearer [^\s]+$/i.test(authorization)) throw new BusinessError('unauthorized', 'Invalid login session.');
  return createSupabaseClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
