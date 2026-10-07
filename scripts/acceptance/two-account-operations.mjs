// Ordinary-account API/RLS evidence. No management key is loaded here.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { acceptanceContext, privateJson, webCookie } from './secure-context.mjs';

const output = resolve(process.env.OTKR_ACCEPTANCE_OUTPUT || 'build/android/acceptance/two-account');
mkdirSync(output, { recursive: true, mode: 0o700 });
const ctx = await acceptanceContext(process.env.OTKR_ACCEPTANCE_CONFIG);
const credentials = privateJson(process.env.OTKR_ACCEPTANCE_CREDENTIALS);
const expectedTables = ['posts', 'likes', 'comments', 'conversations', 'messages', 'asks', 'user_bottles', 'bottle_templates', 'follows', 'blocks', 'profiles', 'notifications'];
if (ctx.config.allowTestWrites !== true || ctx.config.writeScope !== 'new-dedicated-accounts-only'
    || expectedTables.some(table => !ctx.config.allowedTables?.includes(table))
    || ctx.accounts.some(account => !ctx.config.writeConstraints?.onlyUserIds?.includes(account.userId))) {
  throw new Error('Explicit dedicated-account write scope is required.');
}
for (const account of ctx.accounts) {
  const { data, error } = await account.client.auth.getUser();
  if (error || data.user.user_metadata.acceptance_marker !== credentials.marker
      || !credentials.accounts.some(item => item.userId === account.userId)) throw new Error('Dedicated account ownership mismatch.');
}
const marker = 'otkr-real-' + randomUUID();
const report = { kind: 'ordinary-two-account-api-and-rls', executedAt: new Date().toISOString(), marker,
  source: 'target deployment and target database; normal authenticated sessions only',
  originalSchemaFallback: 'Legacy direct fixtures are separately labelled; they do not prove current application write flows.',
  androidPhysical: 'user-acceptance', realDualUI: 'separate-report', checks: [], artifacts: [], profileBackups: [], cleanup: [] };
function save() { writeFileSync(output + '/operations.json', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); }
function assert(value, reason) { if (!value) throw new Error(reason); }
async function db(query) { const result = await query; if (result.error) throw new Error('Database code ' + result.error.code); return result.data; }
async function test(name, callback, tier = 'ordinary-session-RLS') {
  try { const details = await callback(); report.checks.push({ name, tier, status: 'passed', ...(details || {}) }); }
  catch (error) { report.checks.push({ name, tier, status: 'failed', reason: error.message }); }
  save(); console.log(report.checks.at(-1).status.toUpperCase() + ': ' + name);
}
function remember(table, row, owner) {
  report.artifacts.push({ table, id: row.id, owner, ...(table === 'conversations' ? { participants: [row.participant1_id, row.participant2_id] } : {}) }); save(); return row;
}
async function api(account, path, method, body, transport = 'native-bearer') {
  const headers = transport === 'web-cookie' ? { Cookie: webCookie(ctx.supabaseUrl, account.session), Origin: ctx.apiOrigin }
    : { Authorization: 'Bearer ' + account.session.access_token };
  if (body && !(body instanceof FormData)) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  const response = await fetch(ctx.apiOrigin + path, { method, headers, body, signal: AbortSignal.timeout(40000) });
  let json; try { json = await response.json(); } catch { throw new Error('API HTTP ' + response.status + ' without JSON'); }
  return { ok: response.ok, http: response.status, code: json.code, data: json.data || json };
}
const profiles = [], posts = [[], []];
for (const [i, account] of ctx.accounts.entries()) {
  await test('readonly-schema-' + (i ? 'B' : 'A'), async () => {
    for (const table of expectedTables.filter(table => table !== 'profiles')) await db(account.client.from(table).select('*').limit(0));
    profiles[i] = await db(account.client.from('profiles').select('*').eq('id', account.userId).single());
    report.profileBackups.push({ userId: account.userId, bio: profiles[i].bio, allow_anonymous_asks: profiles[i].allow_anonymous_asks }); save();
    return { identityAndProfile: 'verified', businessTablesReadable: true };
  }, 'readonly-preflight');
}
assert(profiles.length === 2 && profiles.every(Boolean), 'Ordinary session table/schema preflight required before writes.');
// Current application paths are tested before creating labelled RLS fixtures.
for (const [i, account] of ctx.accounts.entries()) {
  await test('deployed-post-create-' + (i ? 'B-native' : 'A-web'), async () => {
    const body = new FormData(); body.set('caption', marker + ':api-post:' + i); body.set('visibility', 'public'); body.set('tags', 'realacceptance'); body.set('is_nsfw', 'false');
    const result = await api(account, '/api/posts', 'POST', body, i ? 'native-bearer' : 'web-cookie');
    if (result.ok && result.data?.id) remember('posts', result.data, i);
    assert(result.ok && result.data?.id, 'API HTTP ' + result.http + ' code ' + result.code + '; publish_post RPC absent in schema preflight');
  }, 'deployed-application-API');
  for (const visibility of ['public', 'private', 'followers_only', 'mutuals_only']) {
    await test('legacy-fixture-' + (i ? 'B' : 'A') + '-' + visibility, async () => {
      const row = await db(account.client.from('posts').insert({ author_id: account.userId, caption: marker + ':fixture:' + i + ':' + visibility, visibility, tags: ['realacceptance'] }).select('*').single());
      posts[i].push(remember('posts', row, i)); return { id: row.id };
    }, 'legacy-direct-fixture');
  }
}
async function visible(account, post) { return (await db(account.client.from('posts').select('id,author_id,caption,visibility,likes_count').eq('id', post.id))).length === 1; }
for (const [i, owner] of ctx.accounts.entries()) {
  const peer = ctx.accounts[1 - i], label = i ? 'B-to-A' : 'A-to-B';
  const pub = posts[i].find(post => post.visibility === 'public'), priv = posts[i].find(post => post.visibility === 'private');
  await test('public-visible-' + label, async () => { assert(pub && await visible(peer, pub), 'Public post unavailable to peer'); });
  await test('private-hidden-' + label, async () => { assert(priv && await visible(owner, priv) && !await visible(peer, priv), 'Private post visibility mismatch'); });
  await test('like-refresh-unlike-' + label, async () => {
    await db(peer.client.from('likes').insert({ post_id: pub.id, user_id: peer.userId }));
    assert((await db(owner.client.from('likes').select('user_id').eq('post_id', pub.id))).some(row => row.user_id === peer.userId), 'Author refresh did not show peer like');
    const liked = await db(owner.client.from('posts').select('likes_count').eq('id', pub.id).single()); assert(liked.likes_count === 1, 'Like count not 1');
    await db(peer.client.from('likes').delete().eq('post_id', pub.id).eq('user_id', peer.userId));
    const unliked = await db(owner.client.from('posts').select('likes_count').eq('id', pub.id).single()); assert(unliked.likes_count === 0, 'Unlike count not 0');
  });
  await test('comment-refresh-' + label, async () => {
    const row = await db(peer.client.from('comments').insert({ author_id: peer.userId, post_id: pub.id, content: marker + ':comment:' + label }).select('*').single()); remember('comments', row, 1 - i);
    const read = await db(owner.client.from('comments').select('id,author_id,content').eq('id', row.id)); assert(read.length === 1 && read[0].author_id === peer.userId, 'Author refresh did not show peer comment');
  });
  await test('private-comment-denied-' + label, async () => {
    const result = await peer.client.from('comments').insert({ author_id: peer.userId, post_id: priv.id, content: marker + ':negative-private-comment' }).select('*');
    for (const row of result.data || []) remember('comments', row, 1 - i);
    assert(result.error, 'Peer was able to comment on a private post');
  });
  await test('follow-visibility-' + label, async () => {
    const follower = posts[i].find(p => p.visibility === 'followers_only'), mutual = posts[i].find(p => p.visibility === 'mutuals_only');
    assert(!await visible(peer, follower) && !await visible(peer, mutual), 'No-follow visibility mismatch');
    await db(peer.client.from('follows').insert({ follower_id: peer.userId, following_id: owner.userId }));
    assert(await visible(peer, follower) && !await visible(peer, mutual), 'One-way-follow visibility mismatch');
    await db(owner.client.from('follows').insert({ follower_id: owner.userId, following_id: peer.userId }));
    assert(await visible(peer, mutual), 'Mutual post unavailable after mutual follow');
    await db(owner.client.from('follows').delete().eq('follower_id', owner.userId).eq('following_id', peer.userId));
    await db(peer.client.from('follows').delete().eq('follower_id', peer.userId).eq('following_id', owner.userId));
  });
}
let conversation;
await test('conversation-create', async () => {
  const participants = ctx.accounts.map(a => a.userId).sort();
  conversation = await db(ctx.accounts[0].client.from('conversations').insert({ participant1_id: participants[0], participant2_id: participants[1] }).select('*').single()); remember('conversations', conversation, 0);
});
if (conversation) for (const [i, sender] of ctx.accounts.entries()) {
  const receiver = ctx.accounts[1 - i], direction = i ? 'B-to-A' : 'A-to-B';
  await test('current-message-RPC-' + direction, async () => { await db(sender.client.rpc('send_text_message', { p_id: randomUUID(), p_conversation_id: conversation.id, p_content: marker + ':current-message:' + direction })); }, 'current-client-RPC');
  await test('legacy-DM-unread-read-refresh-' + direction, async () => {
    const message = await db(sender.client.from('messages').insert({ conversation_id: conversation.id, sender_id: sender.userId, content: marker + ':message:' + direction }).select('*').single()); remember('messages', message, i);
    const read = await db(receiver.client.from('messages').select('id,content,is_read,sender_id').eq('id', message.id)); assert(read.length === 1 && !read[0].is_read && read[0].sender_id === sender.userId, 'Receiver message/read-state mismatch');
    const unread = await receiver.client.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversation.id).neq('sender_id', receiver.userId).eq('is_read', false); assert(!unread.error && unread.count === 1, 'Conversation unread is not 1');
    await db(receiver.client.from('messages').update({ is_read: true }).eq('id', message.id));
    const refreshed = await db(sender.client.from('messages').select('is_read').eq('id', message.id).single()); assert(refreshed.is_read, 'Sender refresh did not see read state');
    const cleared = await receiver.client.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversation.id).neq('sender_id', receiver.userId).eq('is_read', false); assert(!cleared.error && cleared.count === 0, 'Unread did not clear');
  }, 'legacy-direct-message-and-RLS');
  await test('current-conversation-inbox-' + direction, async () => { await db(receiver.client.rpc('get_conversation_inbox', { p_limit: 10 })); }, 'current-client-RPC');
}
for (const [i, owner] of ctx.accounts.entries()) {
  const peer = ctx.accounts[1 - i], label = i ? 'B-blocks-A' : 'A-blocks-B';
  await test('block-insert-' + label, async () => { await db(owner.client.from('blocks').insert({ blocker_id: owner.userId, blocked_id: peer.userId })); });
  await test('blocked-public-post-hidden-' + label, async () => { assert(!await visible(peer, posts[i].find(p => p.visibility === 'public')), 'Peer can read blocker public post'); });
  await test('blocked-profile-hidden-' + label, async () => { const rows = await db(peer.client.from('profiles').select('id').eq('id', owner.userId)); assert(rows.length === 0, 'Peer can read blocker profile'); });
  if (conversation) await test('blocked-conversation-hidden-' + label, async () => { const rows = await db(peer.client.from('conversations').select('id').eq('id', conversation.id)); assert(rows.length === 0, 'Blocked conversation remains readable'); });
  await test('blocked-follow-denied-' + label, async () => { const r = await peer.client.from('follows').insert({ follower_id: peer.userId, following_id: owner.userId }); assert(r.error, 'Blocked follow was allowed'); });
  await test('blocked-ask-denied-' + label, async () => {
    const r = await peer.client.from('asks').insert({ asker_id: peer.userId, recipient_id: owner.userId, content: marker + ':blocked-ask', is_anonymous: false }).select('*'); for (const row of r.data || []) remember('asks', row, 1 - i); assert(r.error, 'Blocked question was allowed');
  });
  if (conversation) await test('blocked-message-denied-' + label, async () => {
    const r = await peer.client.from('messages').insert({ sender_id: peer.userId, conversation_id: conversation.id, content: marker + ':blocked-message' }).select('*'); for (const row of r.data || []) remember('messages', row, 1 - i); assert(r.error, 'Blocked message was allowed');
  });
  await test('unblock-restores-access-' + label, async () => {
    await db(owner.client.from('blocks').delete().eq('blocker_id', owner.userId).eq('blocked_id', peer.userId));
    await db(peer.client.from('follows').delete().eq('follower_id', peer.userId).eq('following_id', owner.userId));
    assert(await visible(peer, posts[i].find(p => p.visibility === 'public')), 'Post unavailable after unblock');
    if (conversation) assert((await db(peer.client.from('conversations').select('id').eq('id', conversation.id))).length === 1, 'Conversation unavailable after unblock');
  });
}
for (const [i, asker] of ctx.accounts.entries()) {
  const recipient = ctx.accounts[1 - i], direction = i ? 'B-to-A' : 'A-to-B';
  let question;
  await test('real-name-question-inbox-' + direction, async () => {
    question = await db(asker.client.from('asks').insert({ asker_id: asker.userId, recipient_id: recipient.userId, content: marker + ':question:' + direction, is_anonymous: false }).select('*').single()); remember('asks', question, i);
    const inbox = await db(recipient.client.rpc('get_inbox_asks', { p_ask_ids: [question.id] })); assert(inbox.length === 1 && inbox[0].asker_id === asker.userId, 'Recipient inbox did not see identified question');
  });
  if (question) await test('current-answer-publish-' + direction, async () => {
    const body = new FormData(); body.set('caption', marker + ':answer:' + direction); body.set('tags', 'realacceptance'); body.set('visibility', 'public'); body.set('ask_ids', question.id);
    const result = await api(recipient, '/api/posts', 'POST', body, i ? 'web-cookie' : 'native-bearer'); if (result.ok && result.data?.id) remember('posts', result.data, 1 - i);
    assert(result.ok && result.data?.id, 'Answer API HTTP ' + result.http + ' code ' + result.code + '; required publish_post RPC absent');
  }, 'deployed-application-API');
  await test('anonymous-question-off-denied-' + direction, async () => {
    await db(recipient.client.from('profiles').update({ allow_anonymous_asks: false }).eq('id', recipient.userId));
    const r = await asker.client.from('asks').insert({ asker_id: asker.userId, recipient_id: recipient.userId, content: marker + ':anonymous-off:' + direction, is_anonymous: true }).select('*'); for (const row of r.data || []) remember('asks', row, i); assert(r.error, 'Anonymous question was accepted while disabled');
  });
  await test('anonymous-question-on-masks-identity-' + direction, async () => {
    await db(recipient.client.from('profiles').update({ allow_anonymous_asks: true }).eq('id', recipient.userId));
    const row = await db(asker.client.from('asks').insert({ asker_id: asker.userId, recipient_id: recipient.userId, content: marker + ':anonymous-on:' + direction, is_anonymous: true }).select('*').single()); remember('asks', row, i);
    const inbox = await db(recipient.client.rpc('get_inbox_asks', { p_ask_ids: [row.id] })); assert(inbox.length === 1 && inbox[0].asker_id === null && inbox[0].asker_username === null, 'Anonymous identity exposed or inbox entry missing');
    const direct = await db(recipient.client.from('asks').select('id,asker_id').eq('id', row.id)); assert(direct.length === 0, 'Anonymous raw identity readable by recipient');
  });
}
for (const [i, account] of ctx.accounts.entries()) {
  await test('cross-session-profile-sync-' + (i ? 'B' : 'A'), async () => {
    const item = credentials.accounts[i]; assert(item.userId === account.userId, 'Credential identity mismatch');
    const second = createClient(ctx.supabaseUrl, ctx.config.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const signed = await second.auth.signInWithPassword({ email: item.email, password: item.password }); assert(!signed.error && signed.data.user.id === account.userId, 'Independent login failed');
    const profile = profiles[i], body = new FormData(); for (const field of ['username', 'role', 'pronouns', 'location_region']) body.set(field, profile[field] || ''); body.set('kinks', (profile.kinks || []).join(',')); body.set('bio', marker + ':profile:' + i);
    const result = await api(account, '/api/profile', 'POST', body, i ? 'native-bearer' : 'web-cookie'); assert(result.ok, 'Profile API HTTP ' + result.http + ' code ' + result.code);
    const fresh = await db(second.from('profiles').select('bio').eq('id', account.userId).single()); assert(fresh.bio === marker + ':profile:' + i, 'Independent session did not see saved bio');
    await db(account.client.from('profiles').update({ bio: profile.bio }).eq('id', account.userId));
  }, 'deployed-API-and-independent-session');
  await test('bottle-template-and-peer-read-' + (i ? 'B' : 'A'), async () => {
    const account = ctx.accounts[i], peer = ctx.accounts[1 - i];
    const result = await api(account, '/api/templates', 'POST', { title: marker + ':template:' + i, description: 'Dedicated acceptance fixture', isPublic: true, schema: [{ id: 'acceptance', section_name: 'Acceptance', labels: ['Preference'] }] }, i ? 'native-bearer' : 'web-cookie');
    assert(result.ok && result.data.id, 'Template create HTTP ' + result.http + ' code ' + result.code); const template = remember('bottle_templates', result.data, i);
    const filled = await api(account, '/api/bottles', 'POST', { templateId: template.id, answers: { Preference: i ? 75 : 25 }, color: '#FF69B4' }, i ? 'native-bearer' : 'web-cookie');
    assert(filled.ok && filled.data.id, 'Bottle save HTTP ' + filled.http + ' code ' + filled.code); remember('user_bottles', filled.data, i);
    const rows = await db(peer.client.from('user_bottles').select('user_id,answers,color_hex').eq('id', filled.data.id)); assert(rows.length === 1 && rows[0].user_id === account.userId && rows[0].answers.Preference === (i ? 75 : 25), 'Peer bottle read mismatch');
  }, 'deployed-application-API');
  const template = report.artifacts.find(a => a.table === 'bottle_templates' && a.owner === i);
  if (template) await test('template-archive-preserves-bottle-' + (i ? 'B' : 'A'), async () => {
    const result = await api(account, '/api/templates/' + template.id, 'DELETE'); assert(result.ok, 'Archive API HTTP ' + result.http + ' code ' + result.code + '; archived_at column absent');
    const retained = await db(account.client.from('user_bottles').select('id').eq('template_id', template.id)); assert(retained.length === 1, 'Archiving removed history');
  }, 'deployed-application-API');
}
// Restore only the two dedicated profiles/relations. Object cleanup is a
// separate ownership-bound maintenance step, never part of business assertions.
for (const [i, account] of ctx.accounts.entries()) {
  await test('restore-own-profile-and-relations-' + (i ? 'B' : 'A'), async () => {
    await db(account.client.from('profiles').update({ bio: profiles[i].bio, allow_anonymous_asks: profiles[i].allow_anonymous_asks }).eq('id', account.userId));
    await db(account.client.from('follows').delete().eq('follower_id', account.userId).eq('following_id', ctx.accounts[1 - i].userId));
    await db(account.client.from('blocks').delete().eq('blocker_id', account.userId).eq('blocked_id', ctx.accounts[1 - i].userId));
  }, 'owned-test-cleanup');
}
report.status = report.checks.some(c => c.status === 'failed') ? 'partial-with-failures' : 'api-and-rls-passed';
report.cleanupState = 'objects-retained-for-isolated-Web-UI-check-then-owned-cleanup'; save();
console.log('Evidence: ' + output + '/operations.json');
