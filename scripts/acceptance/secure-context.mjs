import { readFileSync, statSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

export function privateJson(path) {
  try {
    if (!path || !statSync(path).isFile() || (statSync(path).mode & 0o077)) throw new Error();
    return JSON.parse(readFileSync(path,'utf8'));
  } catch { throw new Error('Secure configuration could not be read. Use a private local JSON file with mode 0600.'); }
}
function trustedOrigin(value) {
  let url;
  try { url=new URL(value); } catch { throw new Error('Acceptance origin is invalid.'); }
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) throw new Error('Use HTTPS or a local test origin.');
  return url.origin;
}
export async function acceptanceContext(path) {
  const config=privateJson(path);
  const supabaseUrl=trustedOrigin(config.supabaseUrl);
  const apiOrigin=trustedOrigin(config.apiOrigin);
  if (!config.anonKey || config.anonKey.startsWith('sb_secret_')) throw new Error('Use the existing public client configuration, never a service key.');
  try {
    const role=JSON.parse(Buffer.from(config.anonKey.split('.')[1],'base64url').toString()).role;
    if (role==='service_role') throw new Error('Service keys are forbidden.');
  } catch (error) { if (error.message==='Service keys are forbidden.') throw error; }
  if (!Array.isArray(config.accounts) || config.accounts.length!==2 || config.accounts[0].userId===config.accounts[1].userId) throw new Error('Two distinct authorized test accounts are required.');
  const accounts=[];
  for (const item of config.accounts) {
    if (item.authorizedForAcceptance !== true) throw new Error('Account authorization must be explicit in the local configuration.');
    const saved=privateJson(item.sessionPath), session=saved.session || saved;
    const client=createClient(supabaseUrl,config.anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const result=await client.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
    if (result.error || !result.data.session) throw new Error('An authorized test session is unavailable or expired.');
    const auth=await client.auth.getUser();
    if (auth.error || auth.data.user?.id!==item.userId) throw new Error('Test session identity could not be verified.');
    accounts.push({client,userId:item.userId,session:result.data.session});
  }
  return {config,supabaseUrl,apiOrigin,accounts};
}
export function webCookie(supabaseUrl,session) {
  const key='sb-'+new URL(supabaseUrl).hostname.split('.')[0]+'-auth-token';
  const value='base64-'+Buffer.from(JSON.stringify(session)).toString('base64url');
  if (value.length<=3180) return key+'='+value;
  return Array.from({length:Math.ceil(value.length/3180)},(_,i)=>key+'.'+i+'='+value.slice(i*3180,(i+1)*3180)).join('; ');
}
export async function publishAcceptancePost(context,account,input,transport) {
  const body=new FormData();
  for (const [key,value] of Object.entries(input)) body.append(key,String(value));
  const headers=transport==='web-cookie' ? {Cookie:webCookie(context.supabaseUrl,account.session),Origin:context.apiOrigin} : {Authorization:'Bearer '+account.session.access_token};
  const response=await fetch(context.apiOrigin+'/api/posts',{method:'POST',headers,body});
  let json; try { json=await response.json(); } catch { throw new Error('Acceptance API did not return a supported response.'); }
  if (!response.ok || !json.data?.id) throw new Error('Acceptance post was not confirmed. Verify the API deployment and migration state.');
  return json.data;
}
