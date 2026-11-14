import { expect, test } from 'bun:test';
import { classifyNativeNetworkError } from '../mobile/utils/acceptance-diagnostics';

test('diagnostics return fixed categories without exposing native error details', () => {
  for (const [message, category] of [
    ['Could not retrieve file for uri file:///private/image.jpg', 'multipart-file'],
    ['Binary FormData part needs a content-type header.', 'multipart-format'],
    ['Unable to resolve host private.example', 'dns'],
    ['SSLHandshakeException: private.example', 'tls'],
    ['connection reset by peer', 'connection-reset'],
    ['Network request failed', 'fetch-network'],
    ['Already read', 'body-consumed'],
    ['example is not a function', 'missing-function'],
    ['Cannot read property of undefined', 'missing-value'],
    ['unexpected private data', 'other'],
  ]) expect(classifyNativeNetworkError(message)).toBe(category);
});
