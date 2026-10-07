import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { acceptanceContext } from './secure-context.mjs';
const output=resolve(process.env.OTKR_ACCEPTANCE_OUTPUT || '/tmp/otkr-real-acceptance');
mkdirSync(output,{recursive:true,mode:0o700});
const report={kind:'authorized-real-data-preflight',executedAt:new Date().toISOString(),writes:false,realDualUI:'not-executed',androidPhysical:'not-executed',checks:[],status:'blocked'};
try {
  if (!process.env.OTKR_ACCEPTANCE_CONFIG) throw new Error('Missing OT KR acceptance configuration path: set OTKR_ACCEPTANCE_CONFIG to a private local file containing two authorized session paths and test origins.');
  const context=await acceptanceContext(process.env.OTKR_ACCEPTANCE_CONFIG);
  let missingSchema = false;
  for (const [index,account] of context.accounts.entries()) {
    const names = ['own-profile', 'user-settings', 'template-archive-column', 'own-blocks-RPC', 'inbox-asks-RPC', 'conversation-inbox-RPC', 'following-feed-RPC', 'private-post-media-storage'];
    const results=await Promise.all([
      account.client.from('profiles').select('id,username').eq('id',account.userId).single(),
      account.client.from('user_settings').select('user_id,locale,default_post_visibility,show_sensitive').eq('user_id',account.userId),
      account.client.from('bottle_templates').select('id,archived_at').limit(1),
      account.client.rpc('get_own_blocks',{}),
      account.client.rpc('get_inbox_asks',{}),
      account.client.rpc('get_conversation_inbox',{p_limit:1}),
      account.client.rpc('get_following_post_ids',{p_limit:1}),
      account.client.storage.from('post-media').list(account.userId+'/posts',{limit:1}),
    ]);
    const reads = results.map((result, position) => ({ name: names[position], status: result.error ? 'unavailable' : 'passed', ...(result.error ? { code: result.error.code || 'read-failed' } : {}) }));
    if (results.some(result=>result.error)) missingSchema = true;
    report.checks.push({account:index===0?'A':'B',verifiedIdentity:true,schemaAndOwnReads:reads.every(result=>result.status==='passed') ? 'pass' : 'blocked', reads});
  }
  const api=await fetch(context.apiOrigin+'/api/posts',{method:'POST',body:new FormData()});
  if (api.status!==401) throw new Error('The acceptance API does not enforce the expected unauthenticated boundary.');
  report.checks.push({unauthenticatedApi:'401'});
  report.status=missingSchema ? 'schema-preflight-blocked' : 'preflight-passed';
  if (missingSchema) {
    report.reason='Required schema or RLS reads are unavailable. Per-account read evidence identifies the missing prerequisites; current-client writes remain blocked.';
    process.exitCode=78;
  }
} catch(error) { report.reason=error.message; process.exitCode=78; }
writeFileSync(output+'/preflight.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(report.status.toUpperCase()+': '+(report.reason || 'Authorized reads verified; functional cross-platform and physical tests remain pending.'));
console.log('Evidence: '+output+'/preflight.json');
