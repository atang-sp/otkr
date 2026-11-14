// Executes the actual Expo Web UI with explicit synthetic HTTP fixtures.
// This does not validate Supabase RLS, realtime transport, or Android behavior.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { translate, languages } from '../../packages/i18n/index.ts';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.MOBILE_BASE_URL || 'http://localhost:8083';
const output = process.env.MOBILE_PARITY_ARTIFACT_DIR || '/tmp/otkr-parity-ui-smoke';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true, args: ['--no-sandbox'] });
const checks = [];
const uuid = (prefix, n) => prefix + '-0000-4000-8000-' + String(n).padStart(12, '0');
const userId = uuid('10000000', 1), otherId = uuid('10000000', 2), postId = uuid('20000000', 1), sourceId = uuid('20000000', 2);
const chatId = uuid('30000000', 1), ask1 = uuid('40000000', 1), ask2 = uuid('40000000', 2);
const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'parity@example.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const token = [btoa('{"alg":"HS256","typ":"JWT"}'), btoa(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + 86400 })), 'synthetic-signature'].join('.');
const session = { access_token: token, refresh_token: 'synthetic-refresh', expires_at: Math.floor(Date.now() / 1000) + 86400, expires_in: 86400, token_type: 'bearer', user };
const profile = { id: userId, username: 'parity_reader', bio: 'Original biography', role: '', pronouns: '', location_region: '', kinks: [], avatar_url: null, is_premium: false, allow_anonymous_asks: true, is_banned: false };
const other = { ...profile, id: otherId, username: 'other_reader' };
const source = { id: sourceId, author_id: otherId, title: 'Protected source title', caption: 'Protected source body', tags: ['sensitive-fixture'], is_nsfw: true, image_url: null, compressed_image_url: null, trail_ids: [], profiles: other, created_at: '2026-10-03T00:00:00Z', visibility: 'public', likes_count: 0, reposts_count: 0, comments_count: 0 };
const post = { ...source, id: postId, title: 'Whole card protected title', caption: 'Whole card protected body', is_nsfw: false, tags: ['ordinary'], trail_ids: [sourceId] };
const state = { settings: { user_id: userId, locale: 'zh', show_sensitive: false, default_post_visibility: 'public' }, prefs: [], missingSource: false, missingAsk: false, likeFailure: true, sendFailure: true, publishFailure: false, commentsFailure: true, commentSendFailure: true, profileFailure: true, myProfileFailure: true, followFailure: true, followed: false, blocksReadFailure: true, unblockFailure: true, prefsReadFailure: false, prefsWriteFailure: false };
state.blocks = [other, { ...other, id: uuid('10000000', 3), username: 'second_blocked' }].map(blocked => ({ blocker_id: userId, blocked_id: blocked.id, created_at: '2026-10-03T00:00:00Z', blocked: { id: blocked.id, username: blocked.username, avatar_url: null } }));
const templateId = uuid('90000000',1);
const customTemplate = { id:templateId,creator_id:userId,title:'Custom template title',description:'Custom description',schema:[{section_name:'Hand',labels:['Hand','Paddle']}],usage_count:1,is_public:true,archived_at:null,created_at:'2026-10-03T00:00:00Z' };
const templates = [customTemplate];
let savedBottle = { id:uuid('90000000',2),user_id:userId,template_id:templateId,answers:{Hand:65,Paddle:40,'legacy-note':'preserve me'},color_hex:'#9370DB',updated_at:'2026-10-03T00:00:00Z' };
const writes = { publishes: [], settings: [], readNotifications: [], readMessages: [], sends: [] };
const notifications = Array.from({ length: 45 }, (_, i) => ({ id: uuid('50000000', 45 - i), created_at: '2026-10-03T01:00:00Z', user_id: userId, type: 'LIKE', post_id: postId, actor_id: otherId, actor: { username: 'Actor ' + (45 - i), avatar_url: null }, is_read: false }));
const messages = Array.from({ length: 65 }, (_, i) => ({ id: uuid('60000000', 65 - i), created_at: '2026-10-03T01:00:00Z', conversation_id: chatId, sender_id: otherId, content: 'History message ' + (65 - i), is_read: false }));
const comments = Array.from({ length: 65 }, (_, index) => ({ id: uuid('70000000', index + 1), created_at: '2026-10-03T01:00:00Z', post_id: postId, author_id: otherId, content: 'Comment history ' + (index + 1), profiles: { username: 'other_reader', avatar_url: null } }));
const context = await browser.newContext({ viewport: { width: 393, height: 851 }, isMobile: true, hasTouch: true });
const runtime = [];
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,HEAD,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Expose-Headers': 'Content-Range' };
await context.addInitScript(value => { if (location.protocol.startsWith('http')) localStorage.setItem('sb-placeholder-auth-token', JSON.stringify(value)); }, session);
function pageRows(rows, url) {
  const cursor = url.searchParams.get('or')?.match(/id\.lt\.([0-9a-f-]{36})/i)?.[1];
  const start = cursor ? rows.findIndex(row => row.id === cursor) + 1 : 0;
  return rows.slice(start, start + Number(url.searchParams.get('limit') || 1000));
}
await context.route('**/placeholder.supabase.co/**', async route => {
  const request = route.request(), url = new URL(request.url()), path = url.pathname;
  const method = request.method();
  const body = ['POST','PATCH'].includes(method) ? request.postDataJSON() : null;
  let data = [], status = 200;
  if (method === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; }
  if (path.includes('/auth/v1/user')) data = user;
  else if (path.includes('/auth/v1/token')) data = session;
  else if (path.endsWith('/user_settings')) {
    if (body) { Object.assign(state.settings, Array.isArray(body) ? body[0] : body); writes.settings.push({ ...state.settings }); }
    data = state.settings;
  } else if (path.endsWith('/user_tag_prefs')) {
    if ((method === 'GET' && state.prefsReadFailure) || (method !== 'GET' && state.prefsWriteFailure)) { status = 503; data = { message: 'Synthetic preference failure' }; }
    else {
      if (method === 'POST') state.prefs = [{ ...(Array.isArray(body) ? body[0] : body), id: uuid('80000000',1) }];
      if (method === 'DELETE') state.prefs = [];
      data = state.prefs;
    }
  } else if (path.endsWith('/rpc/get_own_blocks')) {
    if (state.blocksReadFailure) { status = 503; data = { message: 'Synthetic blocks read failure' }; }
    else data = state.blocks;
  } else if (path.endsWith('/blocks') && method === 'DELETE') {
    if (state.unblockFailure) { status = 503; data = { message: 'Synthetic unblock failure' }; }
    else state.blocks = state.blocks.filter(item => url.searchParams.get('blocked_id') !== 'eq.' + item.blocked_id);
  } else if (path.endsWith('/profiles') && ((state.profileFailure && url.searchParams.get('select') === '*') || (state.myProfileFailure && url.searchParams.get('select') === 'username'))) { status = 503; data = { message: 'Synthetic profile read failure' }; }
  else if (path.endsWith('/profiles')) data = url.searchParams.get('username') === 'eq.other_reader' ? other : profile;
  else if (path.endsWith('/follows')) {
    if (method === 'POST' && state.followFailure) { status = 503; data = { message: 'Synthetic follow failure' }; }
    else if (method === 'POST') state.followed = true;
    else if (method === 'DELETE') state.followed = false;
    else data = state.followed ? [{ follower_id: userId, following_id: otherId }] : [];
  }
  else if (path.endsWith('/posts')) {
    const id = url.searchParams.get('id');
    if (url.searchParams.get('select')?.includes('profiles(')) { status = 300; data = { code: 'PGRST201', message: 'Synthetic ambiguous profile relationship' }; }
    else if (id === 'eq.' + sourceId && state.missingSource) { status = 503; data = { message: 'Synthetic unavailable source' }; }
    else data = id === 'eq.' + sourceId || id?.startsWith('in.') ? source : id?.startsWith('eq.') ? post : [post];
  } else if (path.endsWith('/rpc/get_inbox_asks')) {
    data = [{ id: ask1, content: 'Anonymous fixture question', is_anonymous: true, asker_id: null, asker_username: null, asker_avatar_url: null, recipient_id: userId, status: 'PENDING' }];
    if (!state.missingAsk) data.push({ ...data[0], id: ask2, content: 'Named fixture question', is_anonymous: false, asker_id: otherId, asker_username: 'other_reader' });
  } else if (path.endsWith('/rpc/get_conversation_inbox')) data = [{ id: chatId, updated_at: '2026-10-03T01:00:00Z', other_user_id: otherId, username: 'other_reader', avatar_url: null, last_message_content: 'Inbox preview', unread_count: 65 }];
  else if (path.endsWith('/conversations')) data = { id: chatId, participant1_id: userId, participant2_id: otherId, participant1: profile, participant2: other };
  else if (path.endsWith('/notifications')) {
    if (method === 'PATCH') { writes.readNotifications.push(url.searchParams.get('id')); data = []; }
    else data = pageRows(notifications, url);
  } else if (path.endsWith('/messages')) {
    if (method === 'PATCH') { writes.readMessages.push(url.searchParams.get('id')); data = []; }
    else data = pageRows(messages, url);
  } else if (path.endsWith('/comments')) {
    if (method === 'POST' && state.commentSendFailure) { status = 503; data = { message: 'Synthetic comment failure' }; }
    else if (method === 'POST') { const row = { ...body, id: uuid('70000000', 66), created_at: '2026-10-03T02:00:00Z', profiles: profile }; comments.push(row); data = row; }
    else if (state.commentsFailure) { status = 503; data = { message: 'Synthetic comment read failure' }; }
    else { const after = url.searchParams.get('or')?.match(/id\.gt\.([0-9a-f-]{36})/i)?.[1]; data = comments.slice(after ? comments.findIndex(row => row.id === after) + 1 : 0).slice(0, Number(url.searchParams.get('limit') || 1000)); }
  } else if (path.endsWith('/rpc/send_text_message')) {
    writes.sends.push(body);
    if (state.sendFailure) { status = 503; data = { message: 'Synthetic delivery failure' }; }
    else data = [{ id: body.p_id, conversation_id: chatId, sender_id: userId, content: body.p_content, is_read: false, created_at: '2026-10-03T02:00:00Z' }];
  } else if (path.endsWith('/likes') && method === 'POST' && state.likeFailure) { status = 503; data = { message: 'Synthetic like failure' }; }
  else if (path.endsWith('/bottle_templates')) {
    const target=url.searchParams.get('id')?.slice(3);
    if(method==='PATCH'){const original=templates.find(item=>item.id===target);Object.assign(original,body);data=original;}
    else if(method==='POST'){const next={...body,id:uuid('90000000',3),usage_count:0,archived_at:null,created_at:'2026-10-03T00:00:00Z'};templates.push(next);data=next;}
    else data=target?templates.find(item=>item.id===target):templates;
  } else if(path.endsWith('/user_bottles')) {
    if(method==='POST') Object.assign(savedBottle,Array.isArray(body)?body[0]:body);
    data=savedBottle;
  }
  // PostgREST singular/array shapes are fixed fixtures, not copies of app logic.
  if (status === 200 && request.headers().accept?.includes('object') && Array.isArray(data)) data = data[0] ?? null;
  else if (status === 200 && !request.headers().accept?.includes('object') && !path.includes('/auth/') && !path.endsWith('/user_settings') && !Array.isArray(data)) data = [data];
  await route.fulfill({ status, headers: { ...cors, 'Content-Range': '0-0/0' }, contentType: 'application/json', body: method === 'HEAD' ? '' : JSON.stringify(data) });
});
await context.route('**/parity-api.example.invalid/**', async route => {
  const req = route.request();
  if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; }
  const form = await new Response(req.postDataBuffer(), { headers: { 'Content-Type': req.headers()['content-type'] } }).formData();
  if (new URL(req.url()).pathname === '/api/profile') {
    for (const key of ['username','bio','role','pronouns','location_region']) profile[key] = form.get(key);
    profile.kinks = form.get('kinks').split(',');
    await route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ data: { username: profile.username } }) });
  } else {
    writes.publishes.push(Object.fromEntries(form));
    if (state.publishFailure) await route.fulfill({ status: 503, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'Synthetic uncertain response', code: 'database' }) });
    else await route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ data: { id: postId } }) });
  }
});
// Keep synthetic tests independent of external DNS and acknowledge joins;
// no real realtime delivery is exercised by this fixture.
await context.routeWebSocket('wss://placeholder.supabase.co/**', socket => {
  socket.onMessage(message => {
    if (typeof message !== 'string') return;
    const [joinRef, ref, topic, event] = JSON.parse(message);
    if (event === 'phx_join' || event === 'heartbeat') socket.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
  });
});
const page = await context.newPage();
page.on('pageerror', error => runtime.push(error.message));
page.setDefaultTimeout(15000);
const t = key => translate(state.settings.locale, key);
async function go(path) { await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 120000 }); }
async function scrollHistory(id) {
  await page.getByTestId(id).evaluate(node => {
    for (const item of [node, ...node.querySelectorAll('div')]) {
      if (/auto|scroll/.test(getComputedStyle(item).overflowY)) item.scrollTop = item.scrollHeight;
    }
  });
}
async function passed(name) { checks.push(name); console.log('PASS MOCK: ' + name); await page.screenshot({ path: output + '/' + checks.length + '.png' }); }
try {
  await go('/');
  await page.getByText(t('Mobile.p7'), { exact: true }).waitFor();
  assert.equal(await page.getByText(post.title, { exact: true }).count(), 0);
  assert.equal(await page.getByText(post.caption, { exact: true }).count(), 0);
  await page.getByText(t('Mobile.p8'), { exact: true }).click();
  await page.getByText(post.title, { exact: true }).waitFor();
  await passed('sensitive source protects the entire card, and explicit reveal opens it');
  await go('/settings/blocks');
  await page.getByTestId('blocks-load-error').waitFor();
  assert.equal(await page.getByText(t('No blocked users.'), { exact: true }).count(), 0);
  state.blocksReadFailure = false;
  await page.getByRole('button', { name: t('Retry'), exact: true }).click();
  const firstBlocked = page.getByTestId('blocked-user-' + otherId);
  await firstBlocked.waitFor();
  await page.getByText('@second_blocked', { exact: true }).waitFor();
  await firstBlocked.getByRole('button', { name: t('Unblock'), exact: true }).click();
  await page.getByTestId('blocks-operation-error').waitFor();
  assert.equal(state.blocks.length, 2);
  state.unblockFailure = false;
  await firstBlocked.getByRole('button', { name: t('Unblock'), exact: true }).click();
  await firstBlocked.waitFor({ state: 'detached' });
  await page.getByText('@second_blocked', { exact: true }).waitFor();
  assert.equal(state.blocks.length, 1);
  await passed('blocked list read failure retries; failed unblock preserves both rows and retries one');
  state.prefsReadFailure = true;
  await go('/settings/muted-tags');
  await page.getByTestId('preferences-load-error').waitFor();
  assert.equal(await page.getByTestId('preference-tag-input').count(), 0);
  assert.equal(await page.getByRole('switch').count(), 0);
  state.prefsReadFailure = false;
  await page.getByRole('button', { name: t('Retry'), exact: true }).click();
  await page.getByTestId('preference-tag-input').waitFor();
  state.prefsWriteFailure = true;
  await page.getByTestId('preference-tag-input').fill('sensitive-fixture');
  await page.getByRole('button', { name: t('Add'), exact: true }).click();
  await page.getByTestId('preferences-operation-error').waitFor();
  assert.equal(await page.getByTestId('preference-tag-input').inputValue(), 'sensitive-fixture');
  assert.equal(state.prefs.length, 0);
  state.prefsWriteFailure = false;
  await page.getByRole('button', { name: t('Add'), exact: true }).click();
  await page.getByText('#sensitive-fixture', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-testid="preference-tag-input"]')?.value === '');
  assert.equal(await page.getByTestId('preference-tag-input').inputValue(), '');
  await passed('preference read failure blocks replacement; failed tag writes preserve draft and retry');
  state.prefs = [];
  await go('/settings/muted-tags');
  await page.getByPlaceholder(t('Enter a tag...')).fill('sensitive-fixture');
  await page.getByText(t('Add'), { exact: true }).click();
  await page.getByText('#sensitive-fixture', { exact: true }).waitFor();
  await go('/');
  await page.getByRole('tab', { name: t('For You'), exact: true }).waitFor();
  assert.equal(await page.getByText(post.title, { exact: true }).count(), 0);
  await passed('saving a mute preference hides the whole repost chain');
  state.prefs = [];
  await go('/create');
  const editor = page.getByTestId('composer-body');
  await editor.fill('abcdef');
  await editor.press('Home'); await editor.press('ArrowRight');
  await editor.press('Shift+ArrowRight'); await editor.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'B', exact: true }).click();
  assert.equal(await editor.inputValue(), 'a**bc**def');
  await page.getByTestId('composer-preview').click();
  await page.getByText('bc', { exact: true }).waitFor();
  await page.getByTestId('composer-edit').click();
  assert.equal(await editor.inputValue(), 'a**bc**def');
  await page.getByTestId('composer-visibility-private').click();
  await passed('Markdown selection survives toolbar and preview; visibility is remembered');
  state.publishFailure = true;
  await page.getByTestId('composer-publish').click();
  await page.getByText(t('Upload.publishOutcomeUnknown'), { exact: true }).waitFor();
  assert.equal(await page.getByTestId('composer-publish').isDisabled(), true);
  assert.equal(await editor.inputValue(), 'a**bc**def');
  assert.equal(writes.publishes.at(-1).visibility, 'private');
  await page.getByRole('button', { name: t('Upload.publishRetryAfterCheck'), exact: true }).click();
  assert.equal(await page.getByTestId('composer-publish').isEnabled(), true);
  state.publishFailure = false;
  await passed('uncertain publish retains the draft and requires an explicit check before retry');
  state.missingSource = true;
  await go('/create?parent_post_id=' + sourceId);
  await page.getByText(t('Mobile.sourceUnavailable'), { exact: false }).waitFor();
  assert.equal(await page.getByTestId('composer-publish').isDisabled(), true);
  state.missingSource = false;
  await page.getByText(t('Mobile.retry'), { exact: false }).last().click();
  await page.getByText(t('Mobile.sourcePost'), { exact: true }).waitFor();
  assert.equal(await page.getByTestId('composer-image').count(), 0);
  await passed('unavailable source fails closed and retries without a replacement image');
  state.missingAsk = true;
  await go('/create?ask_ids=' + ask1 + ',' + ask2);
  await page.getByText(t('Mobile.questionsUnavailable'), { exact: false }).waitFor();
  assert.equal(await page.getByTestId('composer-publish').isDisabled(), true);
  state.missingAsk = false;
  await page.getByText(t('Mobile.retry'), { exact: false }).last().click();
  await page.getByText('Anonymous fixture question', { exact: true }).waitFor();
  await editor.fill('Both questions answered with **Markdown**.');
  await page.getByTestId('composer-publish').click();
  await page.getByText(t('Post.revealContent'), { exact: true }).click();
  await page.getByText(t('Comments'), { exact: true }).waitFor();
  assert.equal(writes.publishes.at(-1).ask_ids, ask1 + ',' + ask2);
  assert.equal(writes.publishes.at(-1).visibility, 'private');
  await passed('question selection is complete before publishing, and both associations are sent');
  const publishCount = writes.publishes.length;
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.getByText(t('Post.revealContent'), { exact: true }).click();
  await page.getByText(t('Comments'), { exact: true }).waitFor();
  assert.equal(writes.publishes.length, publishCount);
  await passed('detail refresh reads the explicit author relationship without publishing again');
  await page.getByText(t('Mobile.p30'), { exact: true }).waitFor();
  assert.equal(await page.getByText(t('No comments yet. Be the first to reply!'), { exact: true }).count(), 0);
  state.commentsFailure = false;
  await scrollHistory('comment-history');
  await page.getByText(t('Retry'), { exact: true }).last().click();
  await scrollHistory('comment-history');
  await page.getByText(t('Feed.loadMore'), { exact: true }).click();
  await scrollHistory('comment-history');
  await page.getByText(t('Feed.loadMore'), { exact: true }).click();
  await scrollHistory('comment-history');
  await page.getByText('Comment history 65', { exact: true }).waitFor();
  await page.getByTestId('comment-input').fill('Keep this comment draft');
  await page.getByRole('button', { name: t('Post'), exact: true }).click();
  await page.getByText(t('Mobile.p31'), { exact: true }).waitFor();
  assert.equal(await page.getByTestId('comment-input').inputValue(), 'Keep this comment draft');
  state.commentSendFailure = false;
  await page.getByRole('button', { name: t('Post'), exact: true }).click();
  await scrollHistory('comment-history');
  await page.getByText('Keep this comment draft', { exact: true }).waitFor();
  assert.equal(await page.getByTestId('comment-input').inputValue(), '');
  await passed('comment failures are visible, 65-row history loads, and failed drafts retry');
  await go('/settings/edit-profile');
  await page.getByText(t('Mobile.p30'),{exact:true}).waitFor();
  assert.equal(await page.getByTestId('profile-save').count(),0);
  assert.equal(await page.getByTestId('profile-field-username').count(),0);
  state.profileFailure=false;
  await page.getByRole('button',{name:t('Mobile.retry'),exact:true}).last().click();
  await page.getByTestId('profile-field-username').waitFor();
  await passed('profile read failure keeps blank replacement form unavailable and retries');
  await page.getByTestId('profile-field-username').fill('renamed_reader');
  await page.getByTestId('profile-field-role').fill('Switch');
  await page.getByTestId('profile-field-kinks').fill('Hand, Paddle');
  await page.getByTestId('profile-save').click();
  await page.getByText('renamed_reader', { exact: true }).first().waitFor();
  assert.equal(profile.role, 'Switch'); assert.deepEqual(profile.kinks, ['Hand','Paddle']);
  await passed('profile save navigates with the updated username and shared fields');
  await go('/my-profile');
  await page.getByTestId('my-profile-load-error').waitFor();
  assert.equal(await page.getByText(t('Please sign in again.'), { exact: true }).count(), 0);
  state.myProfileFailure = false;
  await page.getByRole('button', { name: t('Retry'), exact: true }).click();
  await page.getByText(t('编辑个人资料'), { exact: true }).waitFor();
  await go('/profile/' + profile.username);
  await page.getByText(t('编辑个人资料'), { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: t('Follow'), exact: true }).count(), 0);
  await passed('own profile load failure retries without a login error; direct route keeps own controls');
  await go('/profile/other_reader');
  await page.getByRole('button', { name: t('Follow'), exact: true }).click();
  await page.getByTestId('profile-operation-error').waitFor();
  assert.equal(state.followed, false);
  state.followFailure = false;
  await page.getByRole('button', { name: t('Follow'), exact: true }).click();
  await page.getByRole('button', { name: t('Following'), exact: true }).waitFor();
  assert.equal(state.followed, true);
  await passed('profile follow failure is visible; retry restores the server follow state');
  await go('/bottles/'+templateId);
  await page.getByText('Custom template title',{exact:true}).waitFor();
  await page.getByRole('slider',{name:'Hand',exact:true}).click();
  await page.getByRole('button',{name:t('保存'),exact:true}).click();
  for(let i=0;i<100 && savedBottle.answers.Hand!==75;i++) await page.waitForTimeout(30);
  assert.equal(savedBottle.answers.Hand,75);assert.equal(savedBottle.answers['legacy-note'],'preserve me');
  await passed('custom bottle labels stay unchanged and re-edit preserves historical fields');
  await go('/bottles/template-editor?id='+templateId);
  await page.getByText(t('已有历史填写，分类和喜好项目不可更改。可编辑标题、简介和公开状态。'),{exact:true}).waitFor();
  assert.equal(await page.getByTestId('template-labels-0').isEditable(),false);
  await page.getByTestId('template-title').fill('Edited custom title');
  await page.getByText(t('保存模板'),{exact:true}).click();
  await page.getByText('Edited custom title',{exact:true}).waitFor();
  assert.deepEqual(customTemplate.schema,[{section_name:'Hand',labels:['Hand','Paddle']}]);
  await go('/bottles/template-editor');
  await page.getByText(t('＋ 添加分类'),{exact:true}).click();
  await page.getByTestId('template-title').fill('New custom template');
  await page.getByTestId('template-section-0').fill('User supplied section');
  await page.getByTestId('template-labels-0').fill('Hand,');
  await page.getByTestId('template-labels-0').press('End');
  await page.getByTestId('template-labels-0').pressSequentially(' Paddle');
  assert.equal(await page.getByTestId('template-labels-0').inputValue(),'Hand, Paddle');
  await page.getByText(t('保存模板'),{exact:true}).click();
  await page.getByText('New custom template',{exact:true}).waitFor();
  assert.deepEqual(templates.at(-1).schema[0].labels,['Hand','Paddle']);
  await passed('used template schema stays locked; a new comma-separated schema saves intact');
  await go('/notifications');
  await page.getByText('Actor 45', { exact: false }).waitFor();
  await page.getByText(t('Chat.loadOlder'), { exact: true }).click();
  for (let i = 0; i < 100 && !writes.readNotifications.some(filter => filter?.includes(notifications[44].id)); i++) await page.waitForTimeout(100);
  assert(writes.readNotifications.some(filter => filter?.includes(notifications[44].id)));
  await page.getByText(t('Chat.loadOlder'), { exact: true }).waitFor({ state: 'detached' });
  for (let i = 0; i < 12 && !await page.getByText('Actor 1', { exact: true }).isVisible(); i++) {
    await scrollHistory('notification-history');
    await page.waitForTimeout(250);
  }
  await page.getByText('Actor 1', { exact: true }).waitFor();
  assert(writes.readNotifications.some(filter => filter?.includes(notifications[0].id)));
  assert(writes.readNotifications.some(filter => filter?.includes(notifications[44].id)));
  await passed('notification UI loads past 30 rows and writes loaded read IDs');
  await go('/messages');
  await page.getByText('Inbox preview', { exact: true }).waitFor();
  await page.getByLabel(t('Chat.unreadCount').replace('{count}','65'), { exact: true }).waitFor();
  await page.getByText('Inbox preview', { exact: true }).click();
  await page.getByText('History message 65', { exact: true }).waitFor();
  await page.getByText(t('Chat.loadOlder'), { exact: true }).click();
  await scrollHistory('chat-history');
  await page.getByText('History message 1', { exact: true }).waitFor();
  await page.getByTestId('chat-input').fill('Retry the same message');
  await page.getByTestId('chat-send').click();
  await page.getByText(t('Chat.sendError'), { exact: false }).waitFor();
  assert.equal(await page.getByTestId('chat-input').inputValue(), 'Retry the same message');
  state.sendFailure = false;
  await page.getByTestId('chat-send').click();
  await page.getByText('Retry the same message', { exact: true }).waitFor();
  assert.equal(writes.sends.length, 2); assert.equal(writes.sends[0].p_id, writes.sends[1].p_id);
  await passed('conversation unread preview, >50 history, failed delivery and stable-ID retry');
  for (const language of languages) {
    await go('/settings');
    await page.getByText(language.label, { exact: true }).click();
    await page.getByText(translate(language.code,'Settings.language'), { exact: true }).waitFor();
    assert.equal(state.settings.locale, language.code);
    await page.getByText(translate(language.code,'Edit Profile'), { exact: true }).waitFor();
  }
  await passed('all seven languages switch actual settings UI and save account locale');
  assert.deepEqual(runtime, []);
  await writeFile(output + '/report.json', JSON.stringify({ kind: 'mock-expo-web-ui', status: 'passed', checks, limitations: ['No real accounts','No actual realtime transport','No Android device','No image upload or Storage HTTP validation'] }, null, 2));
} catch (error) {
  await page.screenshot({ path: output + '/failure.png' }).catch(() => {});
  console.log('SYNTHETIC UI:', await page.locator('body').innerText().catch(() => 'unavailable'));
  await writeFile(output + '/report.json', JSON.stringify({ kind: 'mock-expo-web-ui', status: 'failed', checks, error: error.message }, null, 2));
  throw error;
} finally { await browser.close(); }
