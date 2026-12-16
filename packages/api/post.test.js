import { expect,test } from 'bun:test';
import { editPost,getPostWithAuthor,loadPostPage,loadProfileActivityPage } from './post';
import { presentPosts } from './presentation';
const row={id:'00000000-0000-4000-8000-000000000001',created_at:'2026-10-03T00:00:00.123456+00:00',trail_ids:[]};
test('detail selects the author relationship explicitly and propagates read errors', async () => {
 const calls=[];
 let response={data:{...row,profiles:{username:'author'}},error:null};
 const query={select(value){calls.push(value);return this;},eq(key,value){calls.push([key,value]);return this;},maybeSingle(){return Promise.resolve(response);}};
 const client={from(table){expect(table).toBe('posts');return query;}};
 expect((await getPostWithAuthor(client,row.id)).profiles.username).toBe('author');
 expect(calls[0]).toContain('profiles:author_id(');
 expect(calls[1]).toEqual(['id',row.id]);
 response={data:null,error:new Error('read failed')};
 await expect(getPostWithAuthor(client,row.id)).rejects.toThrow('read failed');
});
function fixture(responses) {
 const calls=[];
 return {calls,client:{from:table=>{
  const query={then:resolve=>resolve(responses[table].shift())};
  for(const method of ['select','eq','in','order','limit','or','contains']) query[method]=(...args)=>{calls.push([table,method,...args]);return query;};
  return query;
 },
 rpc:async()=>({data:null,error:{message:'function not found'}})}};
}
test('feed pages use server tag filtering, stable cursor and loaded interaction flags',async()=>{
 const {client,calls}=fixture({posts:[{data:[row,{...row,id:'extra'}]}],likes:[{data:[{post_id:row.id}]}],reposts:[{data:[]}],comments:[{data:[]}],bookmarks:[{data:[]}]});
 const page=await loadPostPage(client,{viewerId:'viewer',tag:'#SP',before:row,size:1});
 expect(page.hasMore).toBe(true);expect(page.cursor).toEqual({id:row.id,created_at:row.created_at});expect(page.posts[0].initial_liked).toBe(true);
 expect(calls).toContainEqual(['posts','contains','tags',['sp']]);
 expect(calls).toContainEqual(['posts','order','id',{ascending:false}]);
 const empty=await loadPostPage({}, {viewerId:'viewer',authorIds:[]});expect(empty.posts).toEqual([]);expect(empty.hasMore).toBe(false);
});
test('profile activity is ordered by action time and keeps a cursor across hidden posts',async()=>{
 const {client,calls}=fixture({likes:[{data:[{post_id:row.id,created_at:row.created_at,post:null},{post_id:'extra',created_at:row.created_at,post:row}]}],posts:[{data:[]}],reposts:[{data:[]}],comments:[{data:[]}]});
 const page=await loadProfileActivityPage(client,{kind:'likes',profileId:'owner',viewerId:'viewer',before:row,size:1});
 expect(page.posts).toEqual([]);expect(page.hasMore).toBe(true);expect(page.cursor.id).toBe(row.id);
 expect(calls).toContainEqual(['likes','order','post_id',{ascending:false}]);
 expect(calls.find(call=>call[1]==='or')[2]).toContain('post_id.lt.'+row.id);
});
test('comment counts come from one aggregate row per post instead of a comment row scan',async()=>{
 const {client,calls}=fixture({posts:[{data:[]}],likes:[{data:[]}],reposts:[{data:[]}],bookmarks:[{data:[]}]});
 const rpcCalls=[];
 client.rpc=async(name,args)=>{rpcCalls.push([name,args]);return {data:[{post_id:row.id,comment_count:3}],error:null};};
 const posts=await presentPosts(client,[{...row,trail_ids:[]}],'viewer');
 expect(posts[0].comments_count).toBe(3);
 expect(rpcCalls).toEqual([['post_comment_counts',{p_post_ids:[row.id]}]]);
 expect(calls.some(call=>call[0]==='comments')).toBe(false);
});
test('comment counts fall back to the row scan while the aggregate RPC is not deployed',async()=>{
 const {client,calls}=fixture({posts:[{data:[]}],likes:[{data:[]}],reposts:[{data:[]}],comments:[{data:[{post_id:row.id},{post_id:row.id}]}],bookmarks:[{data:[]}]});
 const posts=await presentPosts(client,[{...row,trail_ids:[]}],'viewer');
 expect(posts[0].comments_count).toBe(2);
 expect(calls).toContainEqual(['comments','in','post_id',[row.id]]);
});
test('interaction reads fail visibly and missing trails are marked unavailable',async()=>{
 const {client}=fixture({posts:[{data:[]}],likes:[{data:[]}],reposts:[{data:[]}],comments:[{data:[]}],bookmarks:[{data:[]}]});
 const posts=await presentPosts(client,[{...row,trail_ids:['source']}],'viewer');
 expect(posts[0].source_unavailable).toBe(true);
 const denied=fixture({likes:[{error:{code:'offline'}}],reposts:[{data:[]}],comments:[{data:[]}],bookmarks:[{data:[]}]});
 await expect(presentPosts(denied.client,[row],'viewer')).rejects.toThrow('refresh post interactions');
});
test('following pages filter in the database and keep a cursor when a post disappears between reads',async()=>{
 const {client,calls}=fixture({posts:[{data:[]}],likes:[{data:[]}],reposts:[{data:[]}],comments:[{data:[]}],bookmarks:[{data:[]}]});
 const rpcCalls=[];
 const feedRow={post_id:row.id,action_at:row.created_at,feed_type:'original',reposter_id:null,reposter_username:null};
 client.rpc=async(name,args)=>{rpcCalls.push([name,args]);return {data:[feedRow,{...feedRow,post_id:'00000000-0000-4000-8000-000000000002'}]};};
 const page=await loadPostPage(client,{viewerId:'viewer',following:true,tag:'SP',before:row,size:1});
 expect(page.posts).toEqual([]);expect(page.hasMore).toBe(true);expect(page.cursor.id).toBe(row.id);
 expect(rpcCalls).toEqual([['get_following_feed_ids',{p_limit:2,p_before_time:row.created_at,p_before_id:row.id,p_tag:'sp'}]]);
 expect(calls).toContainEqual(['posts','in','id',[row.id]]);
 expect(calls.some(call=>call[1]==='in'&&call[2]==='author_id')).toBe(false);
});
test('for-you falls back to recent public posts when the ranked feed is empty',async()=>{
 const calls=[];const rpcCalls=[];
 const client={
  rpc:async(name,args)=>{rpcCalls.push([name,args]);return name==='get_for_you_feed_ids'?{data:[],error:null}:{data:[],error:null};},
  from:table=>{
   const responses=table==='posts'?[{data:[{...row,trail_ids:[],profiles:{username:'author'}}],error:null}]:[{data:[],error:null}];
   const query={
    then:resolve=>resolve(responses.shift()),
    select(){return query;},order(){return query;},limit(){return query;},or(){return query;},contains(){return query;},
    eq:(...args)=>{calls.push([table,'eq',...args]);return query;},
    neq:(...args)=>{calls.push([table,'neq',...args]);return query;},
    in:(...args)=>{calls.push([table,'in',...args]);return query;},
   };
   return query;
  },
 };
 const page=await loadPostPage(client,{viewerId:'viewer',forYou:true,size:5});
 expect(page.posts.map(post=>post.id)).toEqual([row.id]);
 expect(page.hasMore).toBe(false);
 expect(page.cursor).toEqual({id:row.id,created_at:row.created_at});
 expect(calls).toContainEqual(['posts','eq','visibility','public']);
 expect(calls).toContainEqual(['posts','neq','author_id','viewer']);
 expect(rpcCalls[0]).toEqual(['get_for_you_feed_ids',{p_limit:6,p_before_time:undefined,p_before_id:undefined,p_tag:undefined}]);
});
test('for-you fallback does not repeat on later cursor pages',async()=>{
 const rpcCalls=[];
 const client={from:()=>{throw new Error('should not query posts');},rpc:async(name,args)=>{rpcCalls.push([name,args]);return {data:[],error:null};}};
 const page=await loadPostPage(client,{viewerId:'viewer',forYou:true,before:row,size:5});
 expect(page).toEqual({posts:[],hasMore:false,cursor:null});
 expect(rpcCalls).toEqual([['get_for_you_feed_ids',{p_limit:6,p_before_time:row.created_at,p_before_id:row.id,p_tag:undefined}]]);
});
test('editPost invokes edit_post RPC with normalized tags and maps domain errors',async()=>{
 const rpcCalls=[];
 const okClient={rpc:async(name,args)=>{rpcCalls.push([name,args]);return {error:null};}};
 await editPost(okClient,row.id,' Updated ',['#SP','OTK','sp']);
 expect(rpcCalls).toEqual([['edit_post',{p_post_id:row.id,p_caption:' Updated ',p_tags:['sp','otk']}]]);
 await expect(editPost({rpc:async()=>({error:{message:'Edit window expired (30 min)'}})},row.id,'x',[])).rejects.toThrow('30 min');
 await expect(editPost({rpc:async()=>({error:{message:'Invalid post content'}})},row.id,'',[])).rejects.toThrow('valid post content');
 await expect(editPost({rpc:async()=>({error:{message:'Not authorized'}})},row.id,'x',[])).rejects.toThrow('Not authorized');
});
