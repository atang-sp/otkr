// Empty payloads, no sessions, and a nil resource ID: authentication boundary only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const output = resolve(process.env.OTKR_ACCEPTANCE_OUTPUT || '/tmp/otkr-anonymous-acceptance');
mkdirSync(output, { recursive: true, mode: 0o700 });
const report = { kind: 'live-anonymous-api-boundaries', executedAt: new Date().toISOString(),
  authenticatedWritesRequested: false, accountsUsed: 0, checks: [], status: 'failed' };

try {
  const metadata = process.env.OTKR_APK_METADATA
    ? JSON.parse(readFileSync(process.env.OTKR_APK_METADATA, 'utf8')) : {};
  const origin = new URL(process.env.OTKR_API_ORIGIN || metadata.api_origin);
  if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/'
      || (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) {
    throw new Error('Use the approved HTTPS API origin or a local test origin.');
  }
  report.apiOrigin = origin.origin;
  const nil = '00000000-0000-0000-0000-000000000000';
  const routes = [
    ['POST', '/api/posts', 'form'], ['POST', '/api/profile', 'form'],
    ['DELETE', '/api/posts/' + nil, null], ['POST', '/api/bottles', 'json'],
    ['POST', '/api/templates', 'json'], ['PUT', '/api/templates/' + nil, 'json'],
    ['DELETE', '/api/templates/' + nil, null],
  ];
  const modes = [
    { name: 'anonymous', headers: {}, status: 401, code: 'unauthorized' },
    { name: 'invalid-authorization', headers: { Authorization: 'Bearer' }, status: 401, code: 'unauthorized' },
    { name: 'foreign-origin', headers: { Origin: 'https://acceptance.example.invalid' }, status: 403, code: 'forbidden' },
  ];
  for (const mode of modes) for (const [method, path, format] of routes) {
    const check = { mode: mode.name, method, path, expectedStatus: mode.status, expectedCode: mode.code };
    try {
      const headers = { ...mode.headers };
      const body = format === 'form' ? new FormData() : format === 'json' ? '{}' : undefined;
      if (format === 'json') headers['Content-Type'] = 'application/json';
      const response = await fetch(origin.origin + path, { method, headers, body,
        redirect: 'error', signal: AbortSignal.timeout(30000) });
      const result = await response.json();
      check.httpStatus = response.status;
      check.businessCode = result.code;
      check.accessDenied = !response.ok && ['unauthorized', 'forbidden'].includes(result.code);
      check.status = response.status === mode.status && result.code === mode.code ? 'passed' : 'failed';
    } catch { check.status = 'failed'; check.reason = 'The request failed or did not return the expected API JSON.'; }
    report.checks.push(check);
    console.log(check.status.toUpperCase() + ': ' + mode.name + ' ' + method + ' ' + path
      + ' HTTP ' + (check.httpStatus ?? 'unavailable'));
  }
  report.passed = report.checks.filter(check => check.status === 'passed').length;
  report.failed = report.checks.length - report.passed;
  report.allResponsesDeniedAccess = report.checks.every(check => check.accessDenied === true);
  report.status = report.failed ? 'failed' : 'anonymous-boundaries-passed';
  if (report.failed) process.exitCode = 1;
} catch (error) { report.reason = error.message; process.exitCode = 78; }
writeFileSync(output + '/anonymous-api.json', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log('Evidence: ' + output + '/anonymous-api.json');
