const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_ALPHABET.length; i++) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(i)] = i;
}

const EXPO_BUILTIN_SYMBOL = Symbol.for('expo.builtin');

/** Decode a base64 string into bytes without relying on Node Buffer or DOM atob. */
export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/[\r\n\s]/g, '');
  if (!clean) return new Uint8Array(0);
  if (clean.length % 4 !== 0) throw new Error('Invalid base64 payload.');

  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const byteLength = (clean.length / 4) * 3 - padding;
  const bytes = new Uint8Array(byteLength);
  let out = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = clean.charCodeAt(i + 2);
    const c3 = clean.charCodeAt(i + 3);
    const b0 = c0 < 128 ? BASE64_LOOKUP[c0] : 255;
    const b1 = c1 < 128 ? BASE64_LOOKUP[c1] : 255;
    const b2 = c2 === 61 ? 0 : c2 < 128 ? BASE64_LOOKUP[c2] : 255;
    const b3 = c3 === 61 ? 0 : c3 < 128 ? BASE64_LOOKUP[c3] : 255;
    if (b0 === 255 || b1 === 255 || b2 === 255 || b3 === 255) {
      throw new Error('Invalid base64 payload.');
    }
    const triple = (b0 << 18) | (b1 << 12) | (b2 << 6) | b3;
    if (out < byteLength) bytes[out++] = (triple >> 16) & 0xff;
    if (out < byteLength) bytes[out++] = (triple >> 8) & 0xff;
    if (out < byteLength) bytes[out++] = triple & 0xff;
  }
  return bytes;
}

/** Detect whether global fetch is Expo WinterCG fetch rather than RN XMLHttpRequest fetch. */
export function isExpoFetch(fetcher: unknown = globalThis.fetch): boolean {
  return Boolean(
    fetcher &&
    (typeof fetcher === 'function' || typeof fetcher === 'object') &&
    (fetcher as Record<symbol, unknown>)[EXPO_BUILTIN_SYMBOL] === true,
  );
}

export interface NativeUriImagePart {
  uri: string;
  name: string;
  type: string;
}

/**
 * Build a React Native streaming file part `{ uri, name, type }` for `XMLHttpRequest` /
 * `RCTNetworking`, or a byte-backed part only when an explicit base64 fallback is supplied.
 */
export function createNativeImagePart(
  image: { uri: string; base64?: string },
  field: 'image' | 'avatar',
  useExpoFetch = false,
) {
  const filename = `${field}.jpg`;
  const contentType = 'image/jpeg';
  if (useExpoFetch && image.base64) {
    const bytes = base64ToUint8Array(image.base64);
    return {
      name: filename,
      type: contentType,
      bytes: () => bytes,
    };
  }
  return { uri: image.uri, name: filename, type: contentType };
}

/**
 * Build a `fetch`-compatible adapter backed by React Native `XMLHttpRequest` so native
 * `FormData` uploads stream `{ uri, name, type }` files directly from disk via OkHttp.
 */
export function createXhrFetcher(XhrClass: typeof XMLHttpRequest = globalThis.XMLHttpRequest): typeof fetch {
  return (input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      if (init?.signal?.aborted) {
        reject(new Error('Aborted'));
        return;
      }

      const xhr = new XhrClass();
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'POST').toUpperCase();
      xhr.open(method, url);
      xhr.responseType = 'text';

      const cleanup = () => {
        init?.signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        xhr.abort();
      };

      if (init?.headers) {
        const entries: Array<[string, string]> = [];
        if (init.headers instanceof Headers) {
          init.headers.forEach((value, key) => {
            entries.push([key, value]);
          });
        } else if (Array.isArray(init.headers)) {
          for (const [key, value] of init.headers) {
            if (value != null) entries.push([key, String(value)]);
          }
        } else {
          for (const [key, value] of Object.entries(init.headers)) {
            if (value != null) entries.push([key, String(value)]);
          }
        }
        for (const [key, value] of entries) {
          // Leave Content-Type unset so native networking emits the multipart boundary.
          if (key.toLowerCase() !== 'content-type') {
            xhr.setRequestHeader(key, value);
          }
        }
      }

      xhr.onload = () => {
        cleanup();
        const bodyText = typeof xhr.responseText === 'string' ? xhr.responseText : '';
        const status = xhr.status || 0;
        if (status === 0) {
          reject(new Error('Network request failed'));
          return;
        }
        resolve({
          ok: status >= 200 && status < 300,
          status,
          text: async () => bodyText,
          json: async () => JSON.parse(bodyText),
        } as unknown as Response);
      };
      xhr.onerror = () => {
        cleanup();
        reject(new Error('Network request failed'));
      };
      xhr.ontimeout = () => {
        cleanup();
        reject(new Error('Network request timed out'));
      };
      xhr.onabort = () => {
        cleanup();
        reject(new Error('Aborted'));
      };

      init?.signal?.addEventListener('abort', onAbort, { once: true });
      xhr.send((init?.body ?? null) as XMLHttpRequestBodyInit | null);
    });
}
