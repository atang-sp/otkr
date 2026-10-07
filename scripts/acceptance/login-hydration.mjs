import { writeFileSync } from 'node:fs';
import { privateJson } from './secure-context.mjs';
const { chromium } = await import('/tmp/otkr-mobile-validation/node_modules/playwright/index.mjs');
const origin = process.env.OTKR_API_ORIGIN || 'http://127.0.0.1:18884';
if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) throw new Error('Local fix validation requires a local origin.');
const credentials = privateJson(process.env.OTKR_ACCEPTANCE_CREDENTIALS), config = privateJson(process.env.OTKR_ACCEPTANCE_CONFIG);
const report = { kind: 'local-login-hydration-safety', localFixOnly: true, checks: [] };
const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage(); let navigation;
    await page.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      if (request.isNavigationRequest() && (request.method() === 'POST' || url.searchParams.has('password'))) {
        navigation = { method: request.method(), passwordInQuery: url.searchParams.has('password') }; return route.abort();
      }
      return route.continue();
    });
    await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
    const form = page.locator('form:has(input[name="password"])');
    const method = await form.getAttribute('method'), disabled = await form.locator('button[type="submit"]').isDisabled();
    await form.evaluate(element => {
      element.querySelector('input[name="email"]').value = 'acceptance@example.invalid';
      element.querySelector('input[name="password"]').value = 'not-a-real-credential';
      element.submit();
    });
    await page.waitForTimeout(500);
    const passed = method?.toLowerCase() === 'post' && disabled && navigation?.method === 'POST' && !navigation.passwordInQuery;
    report.checks.push({ name: 'unhydrated-login', status: passed ? 'passed' : 'failed', method, disabled, navigation, realCredentialsUsed: false, navigationBlockedBeforeNetwork: true });
  } finally { await context.close(); }
  const hydratedContext = await browser.newContext();
  try {
    const page = await hydratedContext.newPage();
    await page.goto(origin + '/login', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => {
      const form = document.querySelector('form:has(input[name="password"])');
      return form && Object.keys(form).some(key => key.startsWith('__reactProps$') && typeof form[key]?.onSubmit === 'function');
    });
    const form = page.locator('form:has(input[name="password"])');
    await form.locator('input[name="email"]').fill(credentials.accounts[0].email); await form.locator('input[name="password"]').fill(credentials.accounts[0].password);
    await form.locator('button[type="submit"]').click(); await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 45000 });
    const name = 'sb-' + new URL(config.supabaseUrl).hostname.split('.')[0] + '-auth-token';
    const value = (await hydratedContext.cookies()).filter(c => c.name === name || c.name.startsWith(name + '.')).sort((a, b) => a.name.localeCompare(b.name)).map(c => c.value).join('');
    const session = JSON.parse(Buffer.from(value.slice(7), 'base64url').toString());
    const response = await fetch(config.supabaseUrl + '/auth/v1/user', { headers: { apikey: config.anonKey, Authorization: 'Bearer ' + session.access_token } });
    const user = await response.json();
    report.checks.push({ name: 'hydrated-ordinary-account-login', status: response.ok && user.id === credentials.accounts[0].userId ? 'passed' : 'failed' });
  } finally { await hydratedContext.close(); }
} catch (error) { report.error = String(error.message).split('\n')[0]; process.exitCode = 1; }
finally {
  await browser.close();
  report.status = report.error || report.checks.some(check => check.status !== 'passed') ? 'failed' : 'passed';
  if (report.status !== 'passed') process.exitCode = 1;
  writeFileSync(process.env.OTKR_ACCEPTANCE_OUTPUT + '/login-hydration-local.json', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
}
console.log(report.status.toUpperCase() + ': local login hydration safety and ordinary account login');
