/** Return only a fixed category; never return or log the underlying error text. */
export function classifyNativeNetworkError(error: string): string {
  if (/^Network request failed$/i.test(error)) return 'fetch-network';
  if (/already read|already consumed|body.*used/i.test(error)) return 'body-consumed';
  if (/is not a function|not a function \(it is/i.test(error)) return 'missing-function';
  if (/cannot read propert|cannot convert undefined|undefined is not an object|null is not an object/i.test(error)) return 'missing-value';
  if (/abort/i.test(error)) return 'aborted';
  if (/blob/i.test(error)) return 'blob';
  if (/invalid.*(header|character)|header.*invalid/i.test(error)) return 'invalid-header';
  if (/\burl\b|uri/i.test(error) && !/Could not retrieve file for uri|Body must have a valid file uri/i.test(error)) return 'url';
  if (/Could not retrieve file for uri|Body must have a valid file uri/i.test(error)) return 'multipart-file';
  if (/FormData part|header format for FormData/i.test(error)) return 'multipart-format';
  if (/formdata|form data/i.test(error)) return 'form-data';
  if (/Unable to resolve host|UnknownHostException/i.test(error)) return 'dns';
  if (/SSLHandshake|SSLPeer|certificate|CertPath/i.test(error)) return 'tls';
  if (/timed out|timeout/i.test(error)) return 'timeout';
  if (/connection reset|unexpected end of stream|broken pipe/i.test(error)) return 'connection-reset';
  if (/failed to connect|connection refused/i.test(error)) return 'connection';
  return 'other';
}
