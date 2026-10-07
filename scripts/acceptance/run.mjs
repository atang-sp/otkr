import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const flags = new Set(process.argv.slice(2));
if ([...flags].some(flag => !['--write-probe', '--physical-flows', '--skip-android'].includes(flag))
    || (flags.has('--skip-android') && flags.has('--physical-flows'))) {
  console.error('Usage: bun scripts/acceptance/run.mjs [--write-probe] [--physical-flows | --skip-android]');
  process.exit(2);
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const output = resolve(process.env.OTKR_ACCEPTANCE_OUTPUT || join(repo, 'build/android/acceptance/run-' + stamp));
mkdirSync(output, { recursive: true, mode: 0o700 });
const privateDir = join(homedir(), '.config/otkr/acceptance');
const environment = { ...process.env,
  OTKR_ACCEPTANCE_CONFIG: process.env.OTKR_ACCEPTANCE_CONFIG || join(privateDir, 'accounts.json'),
  OTKR_ANDROID_CONFIG: process.env.OTKR_ANDROID_CONFIG || join(privateDir, 'android.json'),
};
if (!environment.OTKR_APK_METADATA && !environment.OTKR_API_ORIGIN) {
  try {
    const artifacts = readdirSync(join(repo, 'build/android')).filter(name => /^OTKr-.*\.json$/.test(name))
      .map(name => ({ path: join(repo, 'build/android', name), data: JSON.parse(readFileSync(join(repo, 'build/android', name), 'utf8')) }))
      .filter(item => item.data.status === 'succeeded' && item.data.source_branch === 'master' && item.data.api_origin)
      .sort((a, b) => Date.parse(b.data.finished_at) - Date.parse(a.data.finished_at));
    if (artifacts[0]) environment.OTKR_APK_METADATA = artifacts[0].path;
  } catch { /* The boundary stage records missing metadata without exposing it. */ }
}
const report = { kind: 'real-acceptance-orchestrator', executedAt: new Date().toISOString(),
  status: 'blocked', stages: [], fullRealDualUI: 'not-executed',
  fullPhysicalAcceptance: flags.has('--skip-android') ? 'user-acceptance' : 'not-executed',
  ...(flags.has('--skip-android') ? { androidNote: 'Android 真机由用户验收' } : {}) };

async function stage(name, file, args = [], writes = false) {
  const directory = join(output, name);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return await new Promise(resolveStage => {
    const child = spawn(process.execPath, [join(repo, 'scripts/acceptance', file), ...args], {
      cwd: repo, env: { ...environment, OTKR_ACCEPTANCE_OUTPUT: directory, OTKR_ANDROID_OUTPUT: directory },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '', timedOut = false;
    child.stdout.on('data', data => { log += data; });
    child.stderr.on('data', data => { log += data; });
    // Never terminate the write probe before its ownership-bound cleanup.
    const timer = writes ? null : setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, 720000);
    child.on('error', () => { log += '\nThe acceptance stage could not start.\n'; });
    child.on('close', code => {
      if (timer) clearTimeout(timer);
      writeFileSync(join(directory, 'run.log'), log, { mode: 0o600 });
      const result = { name, exitCode: code, status: timedOut ? 'timed-out' : code === 0 ? 'passed' : code === 78 ? 'blocked' : 'failed', evidence: directory };
      report.stages.push(result);
      console.log(result.status.toUpperCase() + ': ' + name);
      resolveStage(result);
    });
  });
}
const boundaries = await stage('anonymous-api', 'anonymous-api.mjs');
const accounts = await stage('accounts-preflight', 'real-data-preflight.mjs');
const device = flags.has('--skip-android')
  ? { status: 'skipped' }
  : await stage('device-preflight', 'android-physical.mjs');
if (flags.has('--skip-android')) report.stages.push({ name: 'device-preflight', status: 'skipped', reason: 'Android 真机由用户验收' });
if (flags.has('--write-probe')) {
  if (boundaries.status === 'passed' && accounts.status === 'passed') await stage('bidirectional-api', 'bidirectional-data.mjs', [], true);
  else report.stages.push({ name: 'bidirectional-api', status: 'blocked', reason: 'API boundaries and authorized account preflight must pass before any test writes.' });
}
if (flags.has('--physical-flows')) {
  if (device.status === 'passed') await stage('physical-flows', 'android-physical.mjs', ['--run']);
  else report.stages.push({ name: 'physical-flows', status: 'blocked', reason: 'The authorized physical device and approved APK must pass preflight first.' });
}
report.status = report.stages.some(item => ['failed', 'timed-out'].includes(item.status)) ? 'failed'
  : report.stages.some(item => item.status === 'blocked') ? 'blocked' : 'partial-automated-stages-passed';
writeFileSync(join(output, 'summary.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
console.log('Evidence: ' + join(output, 'summary.json'));
process.exitCode = report.status === 'failed' ? 1 : report.status === 'blocked' ? 78 : 0;
