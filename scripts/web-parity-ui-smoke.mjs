// Real Next pages and Server Actions against a local synthetic HTTP fixture.
// No real sessions, production data, Supabase policies or Android are tested.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, createWriteStream } from 'node:fs';
import { translate } from '../packages/i18n/index.ts';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.WEB_PARITY_ARTIFACT_DIR || '/tmp/otkr-web-parity-ui';
mkdirSync(output, { recursive: true });
const backend = 'http://127.0.0.1:54329', origin = 'http://localhost:3006';
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const user = { id:id(1), aud:'authenticated',role:'authenticated',email:'web-parity@example.invalid',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z' };
const token = [btoa('{"alg":"HS256","typ":"JWT"}'),btoa(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+86400})),'synthetic-signature'].join('.');
const session = { access_token:token,refresh_token:'synthetic-refresh',expires_at:Math.floor(Date.now()/1000)+86400,expires_in:86400,token_type:'bearer',user };
const profile = { id:user.id,username:'web_reader',avatar_url:null,bio:'Fixture biography',is_premium:false,is_banned:false,allow_anonymous_asks:true,kinks:[],role:null,pronouns:null,location_region:null };
const other = {...profile,id:id(2),username:'other_reader'};
const settings = {user_id:user.id,locale:'zh',default_post_visibility:'public',show_sensitive:false};
const source = {id:id(100),author_id:other.id,profiles:other,title:'Protected original',caption:'Protected original body',tags:['sensitive-fixture'],is_nsfw:true,trail_ids:[],created_at:'2026-10-03T00:00:00Z',image_url:null,compressed_image_url:null,visibility:'public',likes_count:0,reposts_count:0,comments_count:0};
const posts = Array.from({length:35},(_,i)=>({...source,id:id(99-i),title:i===0?'Protected card title':'Post '+(99-i),caption:'Body '+(99-i),tags:['general'],is_nsfw:false,trail_ids:i===0?[source.id]:[]}));
const observations = {creates:0,likes:0,postQueries:[],readNotifications:[],browserNotificationReads:0};
let createdConversation = false, missingAsks = true, sourceUnavailable = false, commentsFailure = true, templateFailure = true;
let prefsReadFailure = false, prefsWriteFailure = true, unblockFailure = true;
let prefs = [{user_id:user.id,tag:'original_preference',action:'mute'}];
let blocks = [other, {...other,id:id(3),username:'second_blocked'}].map(blocked=>({blocker_id:user.id,blocked_id:blocked.id,created_at:'2026-10-03T00:00:00Z',blocked:{id:blocked.id,username:blocked.username,avatar_url:null}}));
const templates = [];
const comments = Array.from({length:65},(_,i)=>({id:id(600+i),post_id:posts[1].id,author_id:other.id,content:'Web comment '+(i+1),profiles:other,created_at:'2026-10-03T01:00:00Z'}));
function rows(rows,url) {
  const cursor=url.searchParams.get('or')?.match(/id\.lt\.([0-9a-f-]{36})/i)?.[1];
  return rows.slice(cursor?rows.findIndex(row=>row.id===cursor)+1:0).slice(0,Number(url.searchParams.get('limit')||1000));
}
const mock = createServer(async (req,res) => {
  try {
    const url=new URL(req.url,backend),path=url.pathname;
    const chunks=[]; for await(const chunk of req) chunks.push(chunk);
    const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):null;
    let data=[],status=200,count=0;
    if(path.endsWith('/auth/v1/user')) data=user;
    else if(path.endsWith('/auth/v1/token')) data=session;
    else if(path.endsWith('/user_settings')) { if(body) Object.assign(settings,Array.isArray(body)?body[0]:body); data=settings; }
    else if(path.endsWith('/profiles')) data=url.searchParams.get('id')==='eq.'+other.id?other:profile;
    else if(path.endsWith('/user_tag_prefs')) { if(prefsReadFailure){status=503;data={message:'Synthetic preferences read failure'};}else data=prefs; }
    else if(path.endsWith('/rpc/replace_tag_preferences')) { if(prefsWriteFailure){status=503;data={message:'Synthetic preferences write failure'};}else prefs=body.p_preferences; }
    else if(path.endsWith('/rpc/get_own_blocks')) data=blocks;
    else if(path.endsWith('/blocks') && req.method==='DELETE') {
      if(unblockFailure){status=503;data={message:'Synthetic unblock failure'};}
      else blocks=blocks.filter(row=>url.searchParams.get('blocked_id')!=='eq.'+row.blocked_id);
    }
    else if(path.endsWith('/posts')) {
      observations.postQueries.push(url.searchParams.toString());
      const requested=url.searchParams.get('id');
      if(requested?.startsWith('eq.') && sourceUnavailable){status=503;data={message:'Synthetic source failure'};}
      else data=requested==='eq.'+source.id?source:requested?.startsWith('in.')?[source]:requested?.startsWith('eq.')?posts.find(row=>requested==='eq.'+row.id)||null:rows(posts,url);
    } else if(path.endsWith('/comments')) {
      if(commentsFailure){status=503;data={message:'Synthetic comments failure'};}
      else {const after=url.searchParams.get('or')?.match(/id\.gt\.([0-9a-f-]{36})/i)?.[1];data=comments.slice(after?comments.findIndex(row=>row.id===after)+1:0).slice(0,Number(url.searchParams.get('limit')||1000));}
    } else if(path.endsWith('/bottle_templates')) {
      const target=url.searchParams.get('id')?.slice(3);
      if(req.method==='POST' && templateFailure){status=503;data={message:'Synthetic template write failure'};}
      else if(req.method==='POST'){data={...body,id:id(900),usage_count:0,archived_at:null,created_at:'2026-10-03T01:00:00Z'};templates.push(data);}
      else data=target?templates.find(row=>row.id===target):templates;
    } else if(path.endsWith('/follows')) count=1;
    else if(path.endsWith('/likes') && req.method==='POST'){ observations.likes++;status=503;data={message:'Synthetic like failure'}; }
    else if(path.endsWith('/rpc/get_inbox_asks')) data=missingAsks?[]:[{id:id(200),content:'Fixture question',status:'PENDING',is_anonymous:true,asker_id:null,asker_username:null,asker_avatar_url:null}];
    else if(path.endsWith('/rpc/get_conversation_inbox')) data=[];
    else if(path.endsWith('/rpc/get_following_post_ids')) data=rows(posts,url).map(({id,created_at})=>({id,created_at}));
    else if(path.endsWith('/conversations')) {
      if(req.method==='POST'){observations.creates++;createdConversation=true;data={id:id(300),participant1_id:user.id,participant2_id:other.id};}
      else data=createdConversation?{id:id(300),participant1_id:user.id,participant2_id:other.id,participant1:profile,participant2:other}:[];
    } else if(path.endsWith('/notifications')) {
      if(req.method==='GET' && req.headers.origin===origin) observations.browserNotificationReads++;
      if(req.method==='PATCH') observations.readNotifications.push(url.searchParams.get('id'));
      else data=rows(Array.from({length:35},(_,i)=>({id:id(500-i),created_at:'2026-10-03T01:00:00Z',recipient_id:user.id,actor_id:other.id,actor:{username:'Actor '+(35-i),avatar_url:null},type:'LIKE',post_id:posts[1].id,is_read:false})),url);
    }
    if(status===200 && req.headers.accept?.includes('object') && Array.isArray(data)) data=data[0]??null;
    else if(status===200 && !req.headers.accept?.includes('object') && !path.includes('/auth/') && !Array.isArray(data)) data=[data];
    res.writeHead(status,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,HEAD,POST,PATCH,DELETE,OPTIONS','Access-Control-Expose-Headers':'Content-Range','Content-Range':'0-0/'+count});
    res.end(req.method==='HEAD'||req.method==='OPTIONS'?'':JSON.stringify(data));
  } catch {res.writeHead(500,{'Content-Type':'application/json'});res.end('{"message":"Synthetic fixture error"}');}
});
await new Promise((resolve,reject)=>{mock.once('error',reject);mock.listen(54329,'127.0.0.1',resolve);});
const log=createWriteStream(output+'/next-dev.log');
const child=spawn('rtk',['proxy','env','PATH=/home/atang/.cache/pyright-python/nodeenv/bin:'+process.env.PATH,'NEXT_PUBLIC_SUPABASE_URL='+backend,'NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder_key','/home/atang/.cache/pyright-python/nodeenv/bin/node','node_modules/next/dist/bin/next','dev','--port','3006'],{detached:true,stdio:['ignore','pipe','pipe']});
child.stdout.pipe(log);child.stderr.pipe(log);
let browser;
const checks=[];
try {
  let ready=false;
  for(let i=0;i<90;i++){ try {if((await fetch(origin+'/zh/login')).ok){ready=true;break;}}catch{} await new Promise(resolve=>setTimeout(resolve,500)); }
  if(!ready) throw new Error('Local Next fixture did not become ready.');
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1100,height:950}});
  const cookie='base64-'+Buffer.from(JSON.stringify(session)).toString('base64url');
  await context.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin}]);
  const page=await context.newPage(),runtime=[];page.on('pageerror',error=>runtime.push(error.message));page.setDefaultTimeout(20000);
  const t=key=>translate('zh',key);
  async function pass(name){checks.push(name);console.log('PASS MOCK WEB: '+name);await page.screenshot({path:output+'/'+checks.length+'.png'});}
  await page.goto(origin+'/zh');
  await page.getByRole('button',{name:t('Post.revealContent'),exact:false}).first().waitFor();
  assert.equal(await page.getByText('Protected card title',{exact:true}).count(),0);
  await page.getByRole('button',{name:t('Post.revealContent'),exact:false}).first().click();
  await page.getByText('Protected card title',{exact:true}).waitFor();
  await pass('Web whole-card gate reveals only after explicit action');
  sourceUnavailable=true;
  await page.getByTitle(t('Parity.quickRepost'),{exact:true}).nth(1).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText(t('Parity.sourceUnavailable'),{exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:t('Post.publishReblog'),exact:true}).isDisabled(),true);
  sourceUnavailable=false;
  await dialog.getByRole('button',{name:t('Mobile.retry'),exact:true}).click();
  await dialog.getByPlaceholder(t('Post.reblogWithComment')).fill('Recovered source context');
  assert.equal(await dialog.getByRole('button',{name:t('Post.publishReblog'),exact:true}).isDisabled(),false);
  await page.keyboard.press('Escape');
  await pass('Web reblog source failure blocks publish and recovers after retry');
  await page.getByTitle(t('Parity.like'),{exact:true}).nth(1).click();
  await page.getByRole('alert').filter({hasText:t('Post.operationFailed')}).first().waitFor();
  assert(observations.likes>0);
  await pass('Web failed like is visible and leaves retry available');
  await page.getByRole('button',{name:t('Feed.loadMore'),exact:true}).click();
  await page.getByText('Post 65',{exact:true}).waitFor();
  await pass('Web shared timeline reaches past the first 30 posts');
  await page.goto(origin+'/zh/post/'+posts[1].id);
  await page.getByText(t('Mobile.p30'),{exact:true}).waitFor();
  commentsFailure=false;
  await page.getByRole('button',{name:t('Mobile.p29'),exact:true}).click();
  await page.getByText('Web comment 30',{exact:true}).waitFor();
  await page.getByRole('button',{name:t('Feed.loadMore'),exact:true}).click();
  await page.getByText('Web comment 60',{exact:true}).waitFor();
  await page.getByRole('button',{name:t('Feed.loadMore'),exact:true}).click();
  await page.getByText('Web comment 65',{exact:true}).waitFor();
  await pass('Web comment read failure retries through all 65 historical rows');
  await page.goto(origin+'/zh/upload?asks='+id(200));
  await page.getByRole('main').getByText(t('Parity.questionsUnavailable'),{exact:true}).waitFor();
  assert.equal(await page.getByRole('main').locator('form').filter({has:page.locator('textarea')}).count(),0);
  await pass('Web unavailable selected question blocks the publishing form');
  const response=await fetch(origin+'/zh/messages/new?to='+other.id,{headers:{Cookie:'sb-127-auth-token='+cookie,RSC:'1','Next-Router-Prefetch':'1'}});
  assert(response.ok);assert.equal(observations.creates,0);
  await page.goto(origin+'/zh/messages/new?to='+other.id);
  await page.waitForURL('**/messages/'+id(300));
  assert(observations.creates>0);
  await pass('Web conversation is created by mounted navigation, never by prefetch');
  await page.goto(origin+'/zh/notifications');
  for(let i=0;i<100 && !observations.browserNotificationReads;i++) await new Promise(resolve=>setTimeout(resolve,100));
  assert(observations.browserNotificationReads>0,'notification client must hydrate before interaction');
  await page.getByRole('button',{name:t('Notifications.loadOlder'),exact:true}).click();
  await page.getByText('Actor 1',{exact:true}).waitFor();
  assert(observations.readNotifications.some(filter=>filter?.includes(id(466))));
  await pass('Web notification history continues beyond 30 and marks loaded rows');
  await page.goto(origin+'/zh/bottles/create');
  await page.getByTestId('template-title').fill('User supplied custom title');
  await page.getByRole('button',{name:t('Mobile.p46'),exact:true}).click();
  await page.getByTestId('template-section-0').fill('Hand');
  await page.getByTestId('template-labels-0').fill('Hand,');
  await page.getByTestId('template-labels-0').press('End');
  await page.getByTestId('template-labels-0').pressSequentially(' Paddle');
  assert.equal(await page.getByTestId('template-labels-0').inputValue(),'Hand, Paddle');
  await page.getByRole('button',{name:t('Mobile.p41'),exact:true}).click();
  await page.getByRole('alert').filter({hasText:t('Mobile.p31')}).waitFor();
  assert.equal(await page.getByTestId('template-title').inputValue(),'User supplied custom title');
  assert.equal(await page.getByTestId('template-labels-0').inputValue(),'Hand, Paddle');
  templateFailure=false;
  await page.getByRole('button',{name:t('Mobile.p41'),exact:true}).click();
  await page.waitForURL('**/bottles/'+id(900));
  await page.getByRole('slider',{name:'Hand',exact:true}).waitFor();
  assert.deepEqual(templates[0].schema[0].labels,['Hand','Paddle']);
  await pass('Web custom template keeps comma input and draft across failed save and retry');
  prefsReadFailure=true;
  await page.goto(origin+'/zh/settings');
  await page.getByRole('main').getByRole('alert').waitFor();
  assert.equal(await page.getByRole('main').locator('#muted_tags').count(),0);
  prefsReadFailure=false;
  await page.getByRole('main').getByRole('button',{name:t('Retry'),exact:true}).click();
  await page.getByRole('main').locator('#muted_tags').waitFor();
  assert.equal(await page.getByRole('main').locator('#muted_tags').inputValue(),'original_preference');
  const replacement=Array.from({length:40},(_,index)=>'preference_'+index).join(', ');
  await page.getByRole('main').locator('#muted_tags').fill(replacement);
  await page.getByRole('main').getByRole('button',{name:t('Settings.saveSettings'),exact:true}).click();
  await page.getByRole('main').getByRole('alert').filter({hasText:t('Mobile.p31')}).waitFor();
  assert.equal(await page.getByRole('main').locator('#muted_tags').inputValue(),replacement);
  assert.equal(prefs[0].tag,'original_preference');
  prefsWriteFailure=false;
  await page.getByRole('main').getByRole('button',{name:t('Settings.saveSettings'),exact:true}).click();
  await page.getByRole('main').getByText(t('Settings.saved'),{exact:true}).waitFor();
  assert.equal(prefs.length,40);
  await pass('Web preference read failure hides replacement form; long draft survives failed save and retry');
  const firstBlocked=page.getByRole('main').locator('div.flex.items-center.justify-between').filter({has:page.getByText('@other_reader',{exact:true})});
  await firstBlocked.getByRole('button',{name:t('Settings.unblock'),exact:true}).click();
  await page.getByRole('main').getByRole('alert').filter({hasText:t('Mobile.p31')}).waitFor();
  assert.equal(blocks.length,2);
  unblockFailure=false;
  await firstBlocked.getByRole('button',{name:t('Settings.unblock'),exact:true}).click();
  await page.getByRole('main').getByText('@other_reader',{exact:true}).waitFor({state:'detached'});
  await page.getByRole('main').getByText('@second_blocked',{exact:true}).waitFor();
  assert.equal(blocks.length,1);
  await pass('Web failed unblock keeps the row and retry removes only the selected blocked account');
  assert.deepEqual(runtime,[]);
  writeFileSync(output+'/report.json',JSON.stringify({kind:'mock-next-ui',status:'passed',checks,limitations:['No real accounts','No RLS or Storage server','No actual realtime transport','No Android device']},null,2));
} catch(error){
  const failedPage=browser?.contexts().at(-1)?.pages().at(-1);
  if(failedPage){await failedPage.screenshot({path:output+'/failure.png'}).catch(()=>{});console.log('SYNTHETIC WEB UI:',await failedPage.locator('body').innerText().catch(()=>'unavailable'));}
  writeFileSync(output+'/report.json',JSON.stringify({kind:'mock-next-ui',status:'failed',checks,error:error.message},null,2));throw error;
}
finally {if(browser)await browser.close();try {process.kill(-child.pid,'SIGTERM');}catch{} mock.close();log.end();}
