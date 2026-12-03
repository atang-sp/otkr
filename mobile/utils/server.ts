import { Platform } from 'react-native';
import { callServer, RequestOutcomeUnknownError } from '@otkr/api';
import { supabase } from './supabase';
import { classifyNativeNetworkError } from './acceptance-diagnostics';
import { createXhrFetcher } from './multipart-image';

const baseUrl = process.env.EXPO_PUBLIC_API_URL || '';
if (process.env.EXPO_PUBLIC_ACCEPTANCE_DIAGNOSTICS === '1') {
  const xhr = globalThis.XMLHttpRequest as typeof XMLHttpRequest & { __setInterceptor_DO_NOT_USE?: (interceptor: object) => void };
  const requests = new Set<number>();
  xhr?.__setInterceptor_DO_NOT_USE?.({
    requestSent(id: number, url: string, method: string) {
      try {
        const target = new URL(url);
        if (method === 'POST' && target.origin === new URL(baseUrl).origin && target.pathname === '/api/posts') {
          requests.add(id);
          console.warn('OTKR_ACCEPTANCE_NATIVE', 'request-started');
        }
      } catch { /* Ignore unrelated or invalid destinations. */ }
    },
    responseReceived(id: number, _url: string, status: number) {
      if (requests.has(id)) console.warn('OTKR_ACCEPTANCE_HTTP', status);
    },
    dataReceived() {},
    loadingFinished(id: number) { requests.delete(id); },
    loadingFailed(id: number, error: string) {
      if (requests.delete(id)) console.warn('OTKR_ACCEPTANCE_NATIVE', classifyNativeNetworkError(error));
    },
  });
  if (xhr?.__setInterceptor_DO_NOT_USE) console.warn('OTKR_ACCEPTANCE_NATIVE', 'interceptor-ready');
}
export async function serverOperation<T>(path: string, options: { method?: 'POST' | 'DELETE'; body?: FormData; trackOutcome?: boolean; timeoutMs?: number } = {}) {
  const diagnostics = process.env.EXPO_PUBLIC_ACCEPTANCE_DIAGNOSTICS === '1';
  // Native FormData carries streaming `{ uri, name, type }` file parts that require RN XMLHttpRequest/RCTNetworking.
  const baseFetcher = Platform.OS !== 'web' && options.body ? createXhrFetcher() : fetch;
  const fetcher: typeof fetch = diagnostics
    ? async (input, init) => {
        console.warn('OTKR_ACCEPTANCE_FETCH', 'request-started');
        const response = await baseFetcher(input, init);
        console.warn('OTKR_ACCEPTANCE_FETCH_HTTP', response.status);
        return response;
      }
    : baseFetcher;
  try {
    return await callServer<T>(supabase, baseUrl, path, {
      ...options,
      timeoutMs: options.timeoutMs ?? (options.body ? 60000 : undefined),
      fetcher,
    });
  } catch (error) {
    // Only explicitly configured internal builds emit a fixed category and HTTP status.
    if (diagnostics && error instanceof RequestOutcomeUnknownError) {
      console.warn('OTKR_ACCEPTANCE_OUTCOME', error.stage, error.status ?? 0);
      if (error.cause instanceof Error) console.warn('OTKR_ACCEPTANCE_CAUSE_CATEGORY', classifyNativeNetworkError(error.cause.message));
    }
    throw error;
  }
}
