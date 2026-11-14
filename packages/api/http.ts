import type { Client } from './profile';
import { BusinessError, type ApiResult } from './rules';

/** The request was sent but its effect could not be determined from the response. */
export class RequestOutcomeUnknownError extends BusinessError {
  constructor(
    public readonly stage: 'transport-timeout' | 'transport-error' | 'response-invalid' | 'server-error' = 'response-invalid',
    public readonly status?: number,
    public readonly cause?: unknown,
  ) {
    super('network', 'The request outcome is unknown.');
  }
}

export class RequestTimeoutError extends BusinessError {
  constructor() { super('network', 'The request timed out before submission.'); }
}

/** Bound preflight and transport waits even when the underlying operation ignores cancellation. */
export async function withRequestTimeout<T>(operation: PromiseLike<T>, timeoutMs = 30000, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(operation),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => { onTimeout?.(); reject(new RequestTimeoutError()); }, timeoutMs);
      }),
    ]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

/** Universal transport; never accepts a user ID or a service key. */
export async function callServer<T>(client: Client, baseUrl: string, path: string, options: { method?: 'POST' | 'DELETE'; body?: FormData; fetcher?: typeof fetch; trackOutcome?: boolean; timeoutMs?: number } = {}): Promise<T> {
  if (!baseUrl) throw new BusinessError('network', 'The server connection is unavailable.');
  const url = new URL(path, baseUrl.replace(/\/$/, '') + '/');
  const base = new URL(baseUrl);
  if (url.origin !== base.origin) throw new BusinessError('validation', 'Invalid server destination.');
  const { data: { session }, error } = await withRequestTimeout(client.auth.getSession(), options.timeoutMs);
  if (error || !session) throw new BusinessError('unauthorized', 'Please sign in again.');
  const controller = new AbortController();
  let response: Response;
  try {
    response = await withRequestTimeout((options.fetcher ?? fetch)(url.toString(), {
      method: options.method ?? 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: options.body,
      signal: controller.signal,
    }), options.timeoutMs, () => controller.abort());
  } catch (error) {
    if (options.trackOutcome) throw new RequestOutcomeUnknownError(error instanceof RequestTimeoutError ? 'transport-timeout' : 'transport-error', undefined, error);
    throw new BusinessError('network', 'Could not reach the server. Check your connection and retry.');
  }
  let result: ApiResult<T>;
  try { result = await withRequestTimeout(response.json(), options.timeoutMs, () => controller.abort()); }
  catch { if (options.trackOutcome) throw new RequestOutcomeUnknownError(); throw new BusinessError('network', 'The server returned an invalid response. Please retry.'); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) { if (options.trackOutcome) throw new RequestOutcomeUnknownError(); throw new BusinessError('network', 'The server returned an invalid response. Please retry.'); }
  if (!response.ok || result.error) {
    if (options.trackOutcome && (response.status >= 500 || !result.code || ['database', 'network', 'storage'].includes(result.code))) throw new RequestOutcomeUnknownError('server-error', response.status);
    throw new BusinessError(result.code ?? 'network', result.error || 'The operation failed. Please retry.');
  }
  if (!('data' in result)) { if (options.trackOutcome) throw new RequestOutcomeUnknownError(); throw new BusinessError('network', 'The server returned an invalid response.'); }
  return result.data as T;
}
