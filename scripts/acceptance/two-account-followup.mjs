import { readFileSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { acceptanceContext, privateJson } from './secure-context.mjs';
const ctx = await acceptanceContext(process.env.OTKR_ACCEPTANCE_CONFIG);
const credentials = privateJson(process.env.OTKR_ACCEPTANCE_CREDENTIALS);
const path = process.env.OTKR_ACCEPTANCE_OPERATIONS;
const base = JSON.parse(readFileSync(path, 'utf8'));
if (ctx.config.allowTestWrites !== true || ctx.config.writeScope !== 'new-dedicated-accounts-only'
    || credentials.accounts.some((a, i) => a.userId !== ctx.accounts[i].userId)) throw new Error('Dedicated-account write authorization required.');
const report = { kind: 'ordinary-account-corrected-and-additional-probes', executedAt: new Date().toISOString(), checks: [],
  supersededInitialChecks: ['current-answer-publish-A-to-B', 'current-answer-publish-B-to-A'],
  correction: 'Initial answer probe used JSON ask_ids; actual contract is comma-delimited UUIDs. Corrected below. Initial HTTP 400 is harness evidence, not a product failure.',
  fixturePreparation: 'B anonymous setting was prepared with management authority; all assertions and business writes below use ordinary sessions only.' };
const output = path.replace('operations.json', 'followup.json');
function save() { writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); writeFileSync(path, JSON.stringify(base, null, 2) + '\n', { mode: 0o600 }); }
function assert(value, message) { if (!value) throw new Error(message); }
async function db(query) { const r = await query; if (r.error) throw new Error('Database code ' + r.error.code); return r.data; }
async function test(name, action) { try { const details = await action(); report.checks.push({ name, status: 'passed', ...(details || {}) }); } catch (error) { report.checks.push({ name, status: 'failed', reason: error.message }); } save(); console.log(report.checks.at(-1).status.toUpperCase() + ': ' + name); }
for (const [i, asker] of ctx.accounts.entries()) {
  await test('corrected-answer-publish-' + (i ? 'B-to-A' : 'A-to-B'), async () => {
    const recipient = ctx.accounts[1 - i];
    const questions = await db(asker.client.from('asks').select('id').eq('asker_id', asker.userId).eq('recipient_id', recipient.userId).eq('content', base.marker + ':question:' + (i ? 'B-to-A' : 'A-to-B')));
    assert(questions.length === 1, 'Owned source question missing');
    const form = new FormData(); form.set('caption', base.marker + ':correct-answer:' + i); form.set('tags', 'realacceptance'); form.set('visibility', 'public'); form.set('ask_ids', questions[0].id);
    const response = await fetch(ctx.apiOrigin + '/api/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + recipient.session.access_token }, body: form });
    const json = await response.json();
    if (response.ok && json.data?.id) base.artifacts.push({ table: 'posts', id: json.data.id, owner: 1 - i });
    assert(response.ok && json.data?.id, 'Correct answer API HTTP ' + response.status + ' code ' + json.code + '; publish_post RPC absent');
  });
  await test('legacy-bio-only-cross-session-sync-' + (i ? 'B' : 'A'), async () => {
    const profile = await db(asker.client.from('profiles').select('bio').eq('id', asker.userId).single());
    const second = createClient(ctx.supabaseUrl, ctx.config.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const item = credentials.accounts[i], auth = await second.auth.signInWithPassword({ email: item.email, password: item.password }); assert(!auth.error && auth.data.user.id === asker.userId, 'Independent ordinary session failed');
    try {
      await db(asker.client.from('profiles').update({ bio: base.marker + ':bio-sync:' + i }).eq('id', asker.userId));
      const changed = await db(second.from('profiles').select('bio').eq('id', asker.userId).single()); assert(changed.bio === base.marker + ':bio-sync:' + i, 'Second session did not see bio');
    } finally { await db(asker.client.from('profiles').update({ bio: profile.bio }).eq('id', asker.userId)); }
  });
}
const [A, B] = ctx.accounts;
await test('anonymous-disabled-B-ordinary-A-denied', async () => {
  const setting = await db(B.client.from('profiles').select('allow_anonymous_asks').eq('id', B.userId).single()); assert(setting.allow_anonymous_asks === false, 'Dedicated disabled fixture unavailable');
  const r = await A.client.from('asks').insert({ asker_id: A.userId, recipient_id: B.userId, content: base.marker + ':anonymous-disabled-fixture', is_anonymous: true }).select('*');
  for (const row of r.data || []) base.artifacts.push({ table: 'asks', id: row.id, owner: 0 });
  assert(r.error, 'Anonymous question accepted despite recipient allow_anonymous_asks=false');
});
await test('anonymous-enabled-A-B-identity-masked', async () => {
  const setting = await db(A.client.from('profiles').select('allow_anonymous_asks').eq('id', A.userId).single()); assert(setting.allow_anonymous_asks === true, 'Enabled fixture unavailable');
  const row = await db(B.client.from('asks').insert({ asker_id: B.userId, recipient_id: A.userId, content: base.marker + ':anonymous-enabled-fixture', is_anonymous: true }).select('*').single()); base.artifacts.push({ table: 'asks', id: row.id, owner: 1 }); save();
  const inbox = await db(A.client.rpc('get_inbox_asks', { p_ask_ids: [row.id] })); assert(inbox.length === 1 && inbox[0].asker_id === null && inbox[0].asker_username === null, 'RPC leaked anonymous identity');
  const direct = await db(A.client.from('asks').select('id,asker_id').eq('id', row.id)); assert(direct.length === 0, 'Raw anonymous identity was readable by recipient');
});
for (const [i, account] of ctx.accounts.entries()) {
  await test('independent-relation-cleanup-' + (i ? 'B' : 'A'), async () => {
    await db(account.client.from('follows').delete().eq('follower_id', account.userId).eq('following_id', ctx.accounts[1 - i].userId));
    await db(account.client.from('blocks').delete().eq('blocker_id', account.userId).eq('blocked_id', ctx.accounts[1 - i].userId));
    const profile = await db(account.client.from('profiles').select('bio').eq('id', account.userId).single()); assert(profile.bio === base.profileBackups[i].bio, 'Original bio not restored');
  });
}
save(); console.log('Evidence: ' + output);
