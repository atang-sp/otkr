import { expect, test } from 'bun:test';
import { markMessagesRead, markNotificationsRead, mergeMessages, notificationTarget, loadMessagePage, catchUpMessages, notificationTextKey, getOrCreateConversation, unreadCounts } from './messaging';
import { removeComment } from './social';

test('realtime duplicates, send response and reconnect backlog collapse by ID', () => {
  const first = { id: '1', created_at: '2026-10-03T00:00:00Z', is_read: false };
  const second = { id: '2', created_at: '2026-10-03T00:01:00Z', is_read: false };
  expect(mergeMessages([first, second], [second, { ...first, is_read: true }], true)).toEqual([second, { ...first, is_read: true }]);
  expect(mergeMessages([{ ...first, is_read: true }], [first])[0].is_read).toBe(true);
});
test('notification types and missing/blocked actors never create undefined links', () => {
  expect(notificationTarget({ type: 'FOLLOW', actor: { username: 'user' } })).toBe('/profile/user');
  expect(notificationTarget({ type: 'LIKE', post_id: '123' })).toBe('/post/123');
  expect(notificationTarget({ type: 'ask' })).toBe('/asks/inbox');
  expect(notificationTarget({ type: 'ASK_RECEIVED' })).toBe('/asks/inbox');
  expect(notificationTarget({ type: 'ASK_ANSWERED', post_id: 'answer' })).toBe('/post/answer');
  expect(notificationTarget({ type: 'INVITE_JOINED', actor: null })).toBe('/notifications');
});
function recordedClient() {
  const calls = [];
  const query = { update: value => { calls.push(['update', value]); return query; }, delete: value => { calls.push(['delete', value]); return query; }, eq: (...args) => { calls.push(['eq', ...args]); return query; }, neq: (...args) => { calls.push(['neq', ...args]); return query; }, in: (...args) => { calls.push(['in', ...args]); return query; }, then: resolve => resolve({ error: null, count: 0 }) };
  return { calls, client: { from: table => { calls.push(['from', table]); return query; }, auth: { getUser: async () => ({ data: { user: { id: 'recipient' } } }) } } };
}
test('read writes are bounded to actually loaded IDs and the recipient', async () => {
  const { client, calls } = recordedClient();
  await markMessagesRead(client, 'recipient', 'conversation', ['shown-message']);
  expect(calls).toContainEqual(['neq', 'sender_id', 'recipient']);
  expect(calls).toContainEqual(['eq', 'conversation_id', 'conversation']);
  expect(calls).toContainEqual(['in', 'id', ['shown-message']]);
  calls.length = 0;
  await markNotificationsRead(client, 'recipient', ['shown-notification']);
  expect(calls).toContainEqual(['eq', 'recipient_id', 'recipient']);
  expect(calls).toContainEqual(['in', 'id', ['shown-notification']]);
});
test('zero-row deletion is a failure, rather than false success', async () => {
  const { client, calls } = recordedClient();
  await expect(removeComment(client, 'someone-elses-comment')).rejects.toThrow('not deleted');
  expect(calls).toContainEqual(['eq', 'author_id', 'recipient']);
});

function pagedClient(responses) {
  const calls = [];
  return { calls, client: { from: () => {
    const query = { then: resolve => resolve(responses.shift()) };
    for (const method of ['select','eq','or','order','limit']) query[method] = (...args) => { calls.push([method,...args]); return query; };
    return query;
  } } };
}
const cursor = { id: '00000000-0000-4000-8000-000000000001', created_at: '2026-10-03T00:00:00.123456+00:00' };
test('message pages retain microseconds, timestamp ties and a real has-more marker', async () => {
  const { client, calls } = pagedClient([{ data: [cursor, { ...cursor, id:'second' }, { ...cursor, id:'extra' }], error: null }]);
  const page = await loadMessagePage(client, 'conversation', cursor, 2);
  expect(page.messages.length).toBe(2); expect(page.hasMore).toBe(true);
  expect(calls).toContainEqual(['order','id',{ascending:false}]);
  expect(calls).toContainEqual(['or','created_at.lt.' + cursor.created_at + ',and(created_at.eq.' + cursor.created_at + ',id.lt.' + cursor.id + ')']);
  await expect(loadMessagePage(client, 'conversation', { ...cursor, created_at: '2026Z),id.gt.bad' })).rejects.toThrow('cursor');
});
test('reconnect loads every page of a 230-message gap and respects cancellation', async () => {
  const backlog = Array.from({length:230}, (_,i) => ({ id:'00000000-0000-4000-8000-' + (i+2).toString().padStart(12,'0'), created_at:cursor.created_at }));
  const { client } = pagedClient([{data:backlog.slice(0,100)}, {data:backlog.slice(100,200)}, {data:backlog.slice(200)}]);
  const received = [];
  await catchUpMessages(client, 'conversation', cursor, page => received.push(...page));
  expect(received).toEqual(backlog);
  const cancelled = pagedClient([{data:backlog.slice(0,100)},{data:backlog.slice(100)}]);
  let active = true, count = 0;
  await catchUpMessages(cancelled.client, 'conversation', cursor, page => { count+=page.length; active=false; }, () => active);
  expect(count).toBe(100);
  expect(cancelled.calls.filter(call=>call[0]==='limit').length).toBe(1);
});
test('history and reconnect failures are visible rather than empty success', async () => {
  const { client } = pagedClient([{error:{message:'offline'}},{error:{message:'offline'}}]);
  await expect(loadMessagePage(client,'conversation')).rejects.toThrow('load messages');
  await expect(catchUpMessages(client,'conversation',cursor,()=>{})).rejects.toThrow('reconnect');
  expect(notificationTextKey('ask')).toBe('Notifications.ASK_RECEIVED');
  expect(notificationTextKey('unknown')).toBe('Notifications.other');
});

test('new conversations sort participants and recover a concurrent unique-key race', async () => {
  const calls=[], responses=[{data:null,error:null},{data:null,error:{code:'23505'}},{data:{id:'existing'},error:null}];
  const client={auth:{getUser:async()=>({data:{user:{id:'z-user'}},error:null})},from:()=>{
    const query={then:resolve=>resolve(responses.shift())};
    for (const method of ['select','eq','insert','single','maybeSingle']) query[method]=(...args)=>{calls.push([method,...args]);return query;};
    return query;
  }};
  expect(await getOrCreateConversation(client,'a-user')).toEqual({id:'existing'});
  expect(calls).toContainEqual(['insert',{participant1_id:'a-user',participant2_id:'z-user'}]);
  await expect(getOrCreateConversation(client,'z-user')).rejects.toThrow('another user');
  const denied={...client,from:()=>{const query={select:()=>query,eq:()=>query,maybeSingle:async()=>({error:{code:'offline'}})};return query;}};
  await expect(getOrCreateConversation(denied,'a-user')).rejects.toThrow('load the conversation');
});

test('unreadCounts includes notifications, messages, and pending asks', async () => {
  const counts = { notifications: 3, messages: 5, asks: 2 };
  const client = {
    from(table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        neq() { return query; },
        then(resolve) { resolve({ count: counts[table], error: null }); },
      };
      return query;
    },
  };
  expect(await unreadCounts(client, 'u-1')).toEqual({ notifications: 3, messages: 5, pendingAsks: 2 });
});
