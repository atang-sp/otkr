// An authorized API/data probe. Its success is partial evidence, never Web/App
// UI acceptance or physical acceptance. It touches only this run's new posts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { acceptanceContext, publishAcceptancePost } from './secure-context.mjs';
const output = resolve(process.env.OTKR_ACCEPTANCE_OUTPUT || '/tmp/otkr-real-acceptance');
mkdirSync(output, { recursive: true, mode: 0o700 });
const marker = 'otkr-parity-' + randomUUID();
const report = { kind: 'authorized-bidirectional-api-data', executedAt: new Date().toISOString(), status: 'blocked', realDualUI: 'not-executed', androidPhysical: 'not-executed', checks: [], cleanup: [], artifacts: [] };
let context;
let writesStarted = false;
async function read(account, id) {
  const result = await account.client.from('posts').select('id,author_id,caption,visibility').eq('id', id);
  if (result.error) throw new Error('Authorized post read failed.');
  return result.data;
}
try {
  if (!process.env.OTKR_ACCEPTANCE_CONFIG) throw new Error('Missing private acceptance configuration.');
  context = await acceptanceContext(process.env.OTKR_ACCEPTANCE_CONFIG);
  if (context.config.allowTestWrites !== true || context.config.writeScope !== 'new-synthetic-posts-only') throw new Error('This probe requires explicit authorization for new synthetic posts and their cleanup.');
  for (const [index, writer] of context.accounts.entries()) {
    const reader = context.accounts[1 - index];
    const transport = index === 0 ? 'web-cookie' : 'native-bearer';
    for (const visibility of ['public', 'private']) {
      const caption = marker + ':' + transport + ':' + visibility;
      writesStarted = true;
      const created = await publishAcceptancePost(context, writer, { caption, visibility, tags: 'parityacceptance', is_nsfw: 'false' }, transport);
      report.artifacts.push({ id: created.id, owner: index });
      const own = await read(writer, created.id), opposite = await read(reader, created.id);
      if (own.length !== 1 || own[0].author_id !== writer.userId || own[0].caption !== caption) throw new Error('Writer could not verify the newly created post.');
      if (visibility === 'public' ? opposite.length !== 1 || opposite[0].caption !== caption : opposite.length !== 0) throw new Error('Opposite-account visibility did not match the contract.');
      report.checks.push({ writer: index === 0 ? 'A' : 'B', transport, visibility, ownRead: 'pass', oppositeRead: 'pass' });
    }
  }
  report.status = 'partial-api-data-passed';
} catch { report.reason = context ? 'The authorized probe was blocked or failed. Check deployment, authorization scope, and the private report.' : 'Secure sessions and origins were not available; no writes executed.'; process.exitCode = 78; }
finally {
  // A response can be lost after commit. Find only this run's new marker under
  // the authorized writer identities before cleaning up verified owned rows.
  if (context && writesStarted) for (const [index, owner] of context.accounts.entries()) {
    try {
      const { data, error } = await owner.client.from('posts').select('id,author_id,caption')
        .eq('author_id', owner.userId).like('caption', marker + ':%').limit(10);
      if (error) throw new Error();
      for (const row of data ?? []) if (row.author_id === owner.userId && row.caption?.startsWith(marker + ':') && !report.artifacts.some(item => item.id === row.id)) report.artifacts.push({ id: row.id, owner: index });
    } catch { report.cleanup.push({ owner: index, status: 'discovery-pending' }); report.status = 'cleanup-required'; process.exitCode = 78; }
  }
  if (context) for (const artifact of report.artifacts) {
    try {
      const owner = context.accounts[artifact.owner];
      const rows = await read(owner, artifact.id);
      if (rows.length !== 1 || rows[0].author_id !== owner.userId || !rows[0].caption?.startsWith(marker + ':')) throw new Error();
      const response = await fetch(context.apiOrigin + '/api/posts/' + artifact.id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + owner.session.access_token } });
      if (!response.ok || (await read(owner, artifact.id)).length) throw new Error();
      report.cleanup.push({ id: artifact.id, status: 'removed-owned-test-post' });
    } catch { report.cleanup.push({ id: artifact.id, status: 'cleanup-pending' }); report.status = 'cleanup-required'; process.exitCode = 78; }
  }
  writeFileSync(output + '/bidirectional-api.json', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(report.status.toUpperCase() + ': API/data probe only; full UI and Android acceptance remain separate.');
  console.log('Evidence: ' + output + '/bidirectional-api.json');
}
