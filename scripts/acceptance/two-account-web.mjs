// Two newly created, isolated browser contexts. No existing browser profile,
// browser trace, HAR, network body log, or credential screenshot is used.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { acceptanceContext, privateJson } from './secure-context.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/tmp/otkr-mobile-validation/node_modules/playwright/index.mjs');
const ctx = await acceptanceContext(process.env.OTKR_ACCEPTANCE_CONFIG);
const credentials = privateJson(process.env.OTKR_ACCEPTANCE_CREDENTIALS);
const operations = JSON.parse(readFileSync(process.env.OTKR_ACCEPTANCE_OPERATIONS, 'utf8'));
if (credentials.accounts.some((a, i) => a.userId !== ctx.accounts[i].userId)) throw new Error('Dedicated browser identity mismatch.');
const output = resolve(process.env.OTKR_ACCEPTANCE_OUTPUT);
mkdirSync(output, { recursive: true, mode: 0o700 });
const report = { kind: 'two-isolated-real-Web-contexts', executedAt: new Date().toISOString(), origin: ctx.apiOrigin,
  nativeAppUI: 'not-executed', android: 'user-acceptance', existingBrowserProfilesUsed: false, checks: [], screenshots: [] };
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome', headless: true, args: ['--no-sandbox'] });
const pages = [], contexts = [];
function save() { writeFileSync(output + '/web-ui.json', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); }
function assert(value, reason) { if (!value) throw new Error(reason); }
async function check(name, action) {
  try { const details = await action(); report.checks.push({ name, status: 'passed', ...(details || {}) }); }
  catch (error) { report.checks.push({ name, status: 'failed', reason: String(error.message).split('\n')[0].slice(0, 150) }); }
  save(); console.log(report.checks.at(-1).status.toUpperCase() + ': ' + name);
}
async function screenshot(page, name) {
  // Never capture an auth/password form, even after a failed login.
  if (await page.locator('input[type="password"]').count()) return;
  const path = output + '/' + name + '.png'; await page.screenshot({ path, fullPage: true }); report.screenshots.push(path); save();
}
try {
  for (const item of credentials.accounts) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }); contexts.push(context);
    const page = await context.newPage(); pages.push(page); page.setDefaultTimeout(20000);
    await check('real-Web-password-login-' + item.label, async () => {
      await page.goto(ctx.apiOrigin + '/login?redirect=' + encodeURIComponent('/profile/' + item.username), { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => {
        const form = document.querySelector('form');
        return form && Object.keys(form).some(key => key.startsWith('__reactProps$') && typeof form[key]?.onSubmit === 'function');
      });
      await page.locator('input[name="email"]').fill(item.email); await page.locator('input[name="password"]').fill(item.password);
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 45000 });
      const cookies = await context.cookies();
      const name = 'sb-' + new URL(ctx.supabaseUrl).hostname.split('.')[0] + '-auth-token';
      const saved = cookies.filter(c => c.name === name || c.name.startsWith(name + '.')).sort((a, b) => a.name.localeCompare(b.name));
      const value = saved.map(c => c.value).join(''); assert(value.startsWith('base64-'), 'Supabase Web session cookie not found');
      const session = JSON.parse(Buffer.from(value.slice(7), 'base64url').toString());
      const auth = await fetch(ctx.supabaseUrl + '/auth/v1/user', { headers: { apikey: ctx.config.anonKey, Authorization: 'Bearer ' + session.access_token } });
      const user = await auth.json(); assert(auth.ok && user.id === item.userId, 'Browser session identity mismatch');
      writeFileSync('/home/atang/.config/otkr/acceptance/account-' + item.label.toLowerCase() + '-web-session.json', JSON.stringify({ session, cookies: saved }) + '\n', { mode: 0o600 });
      await screenshot(page, item.label + '-after-login'); return { verifiedIdentity: item.label, independentContext: true };
    });
    await check('Web-own-profile-' + item.label, async () => {
      await page.goto(ctx.apiOrigin + '/profile/' + item.username, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { level: 1, name: item.username, exact: true }).first().waitFor(); await screenshot(page, item.label + '-own-profile');
    });
  }
  for (const [i, owner] of credentials.accounts.entries()) {
    const peerPage = pages[1 - i], ownerPage = pages[i], publicPost = operations.artifacts.find(a => a.table === 'posts' && a.owner === i);
    const ownPosts = await ctx.accounts[i].client.from('posts').select('id,caption,visibility').eq('author_id', owner.userId).like('caption', operations.marker + ':%');
    const pub = ownPosts.data?.find(p => p.visibility === 'public'), priv = ownPosts.data?.find(p => p.visibility === 'private');
    if (!pub || !priv || !publicPost) { report.checks.push({ name: 'Web-posts-' + owner.label, status: 'blocked', reason: 'Synthetic fixtures unavailable' }); continue; }
    await check('Web-peer-public-post-' + owner.label, async () => {
      await peerPage.goto(ctx.apiOrigin + '/post/' + pub.id, { waitUntil: 'domcontentloaded' });
      await peerPage.getByText(pub.caption, { exact: true }).waitFor(); await screenshot(peerPage, 'peer-reads-' + owner.label + '-public');
    });
    await check('Web-peer-private-post-denied-' + owner.label, async () => {
      const response = await peerPage.goto(ctx.apiOrigin + '/post/' + priv.id, { waitUntil: 'domcontentloaded' });
      await peerPage.getByRole('heading', { name: '404', exact: true }).waitFor();
      assert([200, 404].includes(response.status()) && await peerPage.getByText(priv.caption, { exact: true }).count() === 0, 'Private route did not show not-found UI without content'); await screenshot(peerPage, 'peer-denied-' + owner.label + '-private');
    });
    await check('Web-public-comment-refresh-' + owner.label, async () => {
      await peerPage.goto(ctx.apiOrigin + '/post/' + pub.id, { waitUntil: 'domcontentloaded' });
      const text = operations.marker + ':web-comment:' + owner.label;
      const input = peerPage.locator('textarea').last(); await input.fill(text); await input.locator('..').locator('button[type="submit"]').click();
      await peerPage.getByText(text, { exact: true }).waitFor();
      await ownerPage.goto(ctx.apiOrigin + '/post/' + pub.id, { waitUntil: 'domcontentloaded' }); await ownerPage.getByText(text, { exact: true }).waitFor();
      await screenshot(ownerPage, owner.label + '-refresh-peer-comment');
    });
  }
  const conversation = operations.artifacts.find(a => a.table === 'conversations');
  if (conversation) for (const [i, item] of credentials.accounts.entries()) {
    const page = pages[i];
    await check('Web-message-history-' + item.label, async () => {
      await page.goto(ctx.apiOrigin + '/messages/' + conversation.id, { waitUntil: 'domcontentloaded' });
      await page.getByText(operations.marker + ':message:A-to-B', { exact: true }).waitFor();
      await page.getByText(operations.marker + ':message:B-to-A', { exact: true }).waitFor(); await screenshot(page, item.label + '-message-history');
    });
    await check('Web-send-message-' + item.label, async () => {
      const text = operations.marker + ':web-message:' + item.label;
      const form = page.locator('form').filter({ has: page.locator('input:not([type="hidden"])') }).last();
      const input = form.locator('input').first(); await input.fill(text); await form.locator('button[type="submit"]').click();
      await page.waitForFunction(value => [...document.querySelectorAll('input')].some(e => e.value === value) && !!document.querySelector('[role="alert"]'), text, { timeout: 15000 });
      await screenshot(page, item.label + '-message-send-error');
      const rows = await ctx.accounts[i].client.from('messages').select('id').eq('conversation_id', conversation.id).eq('content', text);
      assert(!rows.error && rows.data.length === 1, 'UI send failed; draft restored with visible error; required send_text_message RPC absent');
    });
  }
} finally {
  for (const context of contexts) await context.close(); await browser.close();
  report.status = report.checks.some(c => c.status === 'failed') ? 'partial-Web-UI-with-failures' : 'limited-Web-UI-passed'; save();
}
console.log('Evidence: ' + output + '/web-ui.json');
