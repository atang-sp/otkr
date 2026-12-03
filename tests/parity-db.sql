-- Entirely synthetic users in the isolated database. No real account acceptance.
CREATE FUNCTION public.assert_true(condition boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF condition IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', label; END IF; END; $$;
SET session_replication_role = replica;
WITH seeded AS (
  INSERT INTO auth.users(id) SELECT ('00000000-0000-4000-8000-00000000000' || n)::uuid FROM generate_series(1,3) n
  RETURNING id
)
INSERT INTO public.profiles(id,username) SELECT id,'test_' || right(id::text,1) FROM seeded;
INSERT INTO public.asks(id,recipient_id,asker_id,content,is_anonymous,status)
VALUES ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','anonymous question',true,'PENDING'),
       ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003','not your question',false,'PENDING');
SET session_replication_role = origin;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT assert_true((SELECT asker_id IS NULL FROM get_inbox_asks() WHERE id='10000000-0000-4000-8000-000000000001'), 'anonymous inbox hides identity');
SELECT publish_post('{"caption":"answer","tags":["SP","sp"],"visibility":"private"}', ARRAY['10000000-0000-4000-8000-000000000001'::uuid]);
SELECT assert_true((SELECT count(*)=1 FROM posts WHERE caption='answer' AND visibility='private' AND tags=ARRAY['sp']), 'normalized answer saved');
DO $$ BEGIN
  BEGIN
    PERFORM publish_post('{"caption":"must roll back","tags":[]}',ARRAY['10000000-0000-4000-8000-000000000002'::uuid]);
    RAISE EXCEPTION 'forged recipient accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM publish_post('{"caption":"duplicate answer","tags":[]}',ARRAY['10000000-0000-4000-8000-000000000001'::uuid]);
    RAISE EXCEPTION 'already answered accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT assert_true((SELECT count(*)=1 FROM posts), 'failed question transactions create no posts');
SELECT replace_tag_preferences('[{"tag":"care","action":"blur"}]');
DO $$ BEGIN
  BEGIN
    PERFORM replace_tag_preferences('[{"tag":"SP","action":"mute"},{"tag":"sp","action":"blur"}]');
    RAISE EXCEPTION 'invalid duplicate preferences accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
SELECT assert_true((SELECT count(*)=1 FROM user_tag_prefs WHERE tag='care' AND action='blur'), 'failed preference replacement preserves old data');
SELECT assert_true((SELECT count(*)=1 FROM user_settings), 'caller has only own settings');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=0 FROM posts), 'private answer cannot be read by question author');
SELECT assert_true((SELECT count(*)=0 FROM answered_asks), 'private answer question content hidden through view');
SELECT assert_true((SELECT count(*)=0 FROM get_post_asks((SELECT post_id FROM asks WHERE id='10000000-0000-4000-8000-000000000001'))), 'private answer question content hidden through RPC');
SELECT assert_true((SELECT count(*)=0 FROM user_settings), 'settings isolated between accounts');
RESET ROLE;
-- Incremental clients and atomic replacement share the 400-tag boundary.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
SELECT replace_tag_preferences((SELECT jsonb_agg(jsonb_build_object('tag','limit_'||n,'action','mute')) FROM generate_series(1,400) n));
INSERT INTO user_tag_prefs(user_id,tag,action) VALUES(auth.uid(),'limit_1','blur') ON CONFLICT(user_id,tag) DO UPDATE SET action=excluded.action;
SELECT assert_true((SELECT count(*)=400 FROM user_tag_prefs), 'editing an existing tag at the limit stays valid');
DO $$ BEGIN
  BEGIN INSERT INTO user_tag_prefs(user_id,tag,action) VALUES(auth.uid(),'over_limit','mute'); RAISE EXCEPTION 'incremental preference limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM replace_tag_preferences((SELECT jsonb_agg(jsonb_build_object('tag','too_many_'||n,'action','mute')) FROM generate_series(1,401) n)); RAISE EXCEPTION 'replacement preference limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT assert_true((SELECT count(*)=400 FROM user_tag_prefs), 'rejected tag writes preserve all existing preferences');
UPDATE user_tag_prefs SET tag='limit_renamed' WHERE tag='limit_1';
SELECT assert_true((SELECT action='blur' FROM user_tag_prefs WHERE tag='limit_renamed'), 'renaming at the limit keeps the existing action');
DELETE FROM user_tag_prefs WHERE tag='limit_400';
INSERT INTO user_tag_prefs(user_id,tag,action) VALUES(auth.uid(),'replacement_tag','mute');
SELECT assert_true((SELECT count(*)=400 FROM user_tag_prefs), 'deleting one tag makes space for a new tag');
SELECT replace_tag_preferences('[]');
RESET ROLE;
SELECT assert_true((SELECT status='ANSWERED' AND post_id IS NOT NULL FROM asks WHERE id='10000000-0000-4000-8000-000000000001'), 'answer linkage committed');
SELECT assert_true((SELECT status='PENDING' AND post_id IS NULL FROM asks WHERE id='10000000-0000-4000-8000-000000000002'), 'other recipient question untouched');
SET ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM public.publish_post('{"caption":"unauthorized","tags":[]}');
    RAISE EXCEPTION 'anonymous publish accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Actual SQL role/RLS tests, distinct from pure business-rule tests.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT publish_post('{"caption":"public scope","visibility":"public","tags":[]}');
SELECT publish_post('{"caption":"follower scope","visibility":"followers_only","tags":[]}');
SELECT publish_post('{"caption":"mutual scope","visibility":"mutuals_only","tags":[]}');
SELECT assert_true((SELECT count(*)=4 FROM posts), 'owner sees all four scopes');
DO $$ BEGIN
  BEGIN UPDATE profiles SET is_premium=true WHERE id=auth.uid(); RAISE EXCEPTION 'premium escalation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE profiles SET is_banned=false WHERE id=auth.uid(); RAISE EXCEPTION 'moderation escalation accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=1 FROM posts), 'stranger sees public only');
SELECT assert_true((SELECT count(*)=1 FROM get_mixed_feed(NULL,auth.uid(),20,0)), 'mixed feed RPC respects private post RLS');
SELECT set_config('parity.original',(SELECT id::text FROM posts WHERE caption='public scope'),false);
INSERT INTO follows(follower_id,following_id) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000001');
SELECT assert_true((SELECT count(*)=2 FROM posts), 'one-way follower sees public and followers only');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
INSERT INTO follows(follower_id,following_id) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000002');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=3 FROM posts), 'mutual sees all except private');
SELECT publish_post(jsonb_build_object('caption','quote','tags','[]'::jsonb,'parent_post_id',(SELECT id FROM posts WHERE caption='public scope')));
SELECT assert_true((SELECT cardinality(trail_ids)=1 AND root_post_id=parent_post_id FROM posts WHERE caption='quote'), 'server derives reblog trail');
SELECT set_config('parity.quote',(SELECT id::text FROM posts WHERE caption='quote'),false);
INSERT INTO likes(post_id,user_id) VALUES(current_setting('parity.original')::uuid,auth.uid());
INSERT INTO reposts(post_id,user_id) VALUES(current_setting('parity.original')::uuid,auth.uid());
SELECT assert_true((SELECT likes_count=1 AND reposts_count=1 FROM posts WHERE id=current_setting('parity.original')::uuid), 'interaction counters update under RLS');
INSERT INTO comments(id,post_id,author_id,content) VALUES('60000000-0000-4000-8000-000000000001',current_setting('parity.original')::uuid,auth.uid(),' comment ');
SELECT assert_true((SELECT content='comment' FROM comments LIMIT 1), 'server normalizes direct comments');
DO $$ BEGIN
  BEGIN INSERT INTO comments(post_id,author_id,content) VALUES(current_setting('parity.original')::uuid,auth.uid(),repeat('😀',251)); RAISE EXCEPTION 'comment UTF16 limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO comments(post_id,author_id,content) VALUES(current_setting('parity.original')::uuid,'00000000-0000-4000-8000-000000000001','spoofed'); RAISE EXCEPTION 'comment author spoofed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM delete_own_post(current_setting('parity.original')::uuid); RAISE EXCEPTION 'another authors post deleted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
DELETE FROM comments WHERE id='60000000-0000-4000-8000-000000000001';
SELECT assert_true((SELECT count(*)=1 FROM comments), 'other author cannot delete comment');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
DELETE FROM comments WHERE id='60000000-0000-4000-8000-000000000001';
DELETE FROM likes WHERE user_id=auth.uid();
DELETE FROM reposts WHERE user_id=auth.uid();
SELECT assert_true((SELECT likes_count=0 AND reposts_count=0 FROM posts WHERE id=current_setting('parity.original')::uuid), 'removed interactions update counters');
INSERT INTO conversations(id,participant1_id,participant2_id) VALUES('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',auth.uid());
SELECT send_text_message('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','hello');
SELECT send_text_message('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','hello');
SELECT assert_true((SELECT count(*)=1 FROM messages), 'retry keeps one stable message');
DO $$ BEGIN
  BEGIN PERFORM send_text_message('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','different'); RAISE EXCEPTION 'ID collision accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
UPDATE messages SET is_read=true WHERE id='30000000-0000-4000-8000-000000000001';
SELECT assert_true((SELECT is_read FROM messages LIMIT 1), 'recipient writes read status');
DO $$ BEGIN
  BEGIN UPDATE messages SET content='forged'; RAISE EXCEPTION 'message content mutable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE messages SET is_read=false; RAISE EXCEPTION 'read status downgrade allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
INSERT INTO blocks(blocker_id,blocked_id) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000002');
SELECT assert_true((SELECT count(*)=0 FROM profiles WHERE username='test_2'), 'blocker cannot read blocked profile');
SELECT assert_true((SELECT count(*)=0 FROM conversations), 'blocked conversation hidden but not deleted');
SELECT assert_true((SELECT blocked->>'username'='test_2' FROM get_own_blocks()), 'block list retains minimal target identity');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=0 FROM profiles WHERE username='test_1'), 'blocked user cannot read blocker profile');
SELECT assert_true((SELECT count(*)=0 FROM posts), 'blocked sources and inherited quotes hidden');
SELECT assert_true((SELECT count(*)=0 FROM messages), 'blocked messages hidden');
SELECT assert_true((SELECT count(*)=0 FROM get_mixed_feed(NULL,auth.uid(),20,0)), 'mixed feed does not bypass block or source visibility');
SELECT assert_true((SELECT count(*)=0 FROM get_trending_tags()), 'trending tags do not expose blocked content');
SELECT assert_true((SELECT count(*)=0 FROM get_own_blocks()), 'blocked user cannot read blockers list');
SELECT assert_true((delete_own_post(current_setting('parity.quote')::uuid)->>'image_url') IS NULL, 'owner deletes hidden quote without cleaning source image');
DO $$ BEGIN
  BEGIN INSERT INTO follows VALUES(auth.uid(),'00000000-0000-4000-8000-000000000001',now()); RAISE EXCEPTION 'blocked follow accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO asks(asker_id,recipient_id,content) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000001','blocked ask'); RAISE EXCEPTION 'blocked ask accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM send_text_message('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','blocked'); RAISE EXCEPTION 'blocked message accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DELETE FROM blocks WHERE blocker_id=auth.uid();
UPDATE profiles SET allow_anonymous_asks=false WHERE id=auth.uid();
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
  BEGIN INSERT INTO asks(asker_id,recipient_id,content,is_anonymous) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000001','anonymous disabled',true); RAISE EXCEPTION 'anonymous switch bypassed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT assert_true((SELECT count(*)=1 FROM messages), 'unblock restores historical messages');
INSERT INTO bottle_templates(id,creator_id,title,schema) VALUES('40000000-0000-4000-8000-000000000001',auth.uid(),'custom','[{"section_name":"Tools","labels":["Hand","Paddle"]}]');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
INSERT INTO user_bottles(user_id,template_id,answers,color_hex) VALUES(auth.uid(),'40000000-0000-4000-8000-000000000001','{"Hand":80,"Paddle":20}','#9370DB');
UPDATE user_bottles SET answers='{"Hand":100,"Paddle":0}',color_hex='#ef4444';
SELECT assert_true((SELECT color_hex='#ef4444' AND answers->>'Hand'='100' FROM user_bottles LIMIT 1), 'answers and color reeditable');
DO $$ BEGIN
  BEGIN UPDATE user_bottles SET answers='{"Hand":101}'; RAISE EXCEPTION 'out of range preference accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT usage_count=1 FROM bottle_templates WHERE title='custom'), 'trusted counter records one unique fill');
DO $$ BEGIN
  BEGIN UPDATE bottle_templates SET schema='[{"section_name":"changed","labels":["New"]}]' WHERE title='custom'; RAISE EXCEPTION 'used schema changed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN DELETE FROM bottle_templates WHERE title='custom'; RAISE EXCEPTION 'cascade deletion permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
UPDATE bottle_templates SET archived_at=now(),title='retired' WHERE title='custom';
SELECT assert_true((SELECT count(*)=1 FROM user_bottles), 'retired template preserves historical fill');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
UPDATE user_bottles SET answers='{"Hand":90,"Paddle":10}';
SELECT assert_true((SELECT answers->>'Hand'='90' FROM user_bottles LIMIT 1), 'retired historical answers remain editable');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
DO $$ BEGIN
  BEGIN INSERT INTO user_bottles(user_id,template_id,answers,color_hex) VALUES(auth.uid(),'40000000-0000-4000-8000-000000000001','{}','#9370DB'); RAISE EXCEPTION 'new fill on archived template accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT assert_true(public.utf16_length('😀')=2, 'SQL and JavaScript agree on emoji length');
DO $$ BEGIN
  BEGIN PERFORM publish_post(jsonb_build_object('caption',repeat('😀',5001),'tags','[]'::jsonb)); RAISE EXCEPTION 'UTF16 body limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM publish_post(jsonb_build_object('caption','oversized tag','tags',jsonb_build_array(repeat('😀',16)))); RAISE EXCEPTION 'RPC UTF16 tag limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO posts(author_id,caption,tags) VALUES(auth.uid(),'oversized direct tag',ARRAY[repeat('😀',16)]); RAISE EXCEPTION 'direct UTF16 tag limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM replace_tag_preferences(jsonb_build_array(jsonb_build_object('tag',repeat('😀',16),'action','mute'))); RAISE EXCEPTION 'preference UTF16 tag limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT assert_true((SELECT count(*)=1 FROM user_tag_prefs WHERE tag='care' AND action='blur'), 'invalid UTF16 preference preserves old data');

-- Old direct clients cannot forge read state, identity or bypass limits.
INSERT INTO messages(id,conversation_id,sender_id,content,is_read)
VALUES('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',auth.uid(),' direct legacy message ',true);
SELECT assert_true((SELECT NOT is_read AND content='direct legacy message' FROM messages WHERE id='30000000-0000-4000-8000-000000000003'), 'direct send starts unread and trims text');
UPDATE messages SET is_read=true WHERE id='30000000-0000-4000-8000-000000000003';
SELECT assert_true((SELECT NOT is_read FROM messages WHERE id='30000000-0000-4000-8000-000000000003'), 'sender cannot mark own message read');
DO $$ BEGIN
  BEGIN INSERT INTO messages(conversation_id,sender_id,content) VALUES('20000000-0000-4000-8000-000000000001',auth.uid(),repeat('😀',5001)); RAISE EXCEPTION 'direct message UTF16 limit bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO messages(conversation_id,sender_id,content) VALUES('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','spoofed'); RAISE EXCEPTION 'direct message sender spoofed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- The same two-unused-code quota applies to RPC and direct INSERT.
DO $$ BEGIN
  BEGIN INSERT INTO invites(code,created_by,used_by,used_at) VALUES('FORGEDUSE',auth.uid(),'00000000-0000-4000-8000-000000000002',now()); RAISE EXCEPTION 'invite use forged'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO invites(code,created_by,used_at) VALUES('FORGEDTIME',auth.uid(),now()); RAISE EXCEPTION 'invite use time forged'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO invites(code,created_by) VALUES('FORGEDOWNER','00000000-0000-4000-8000-000000000002'); RAISE EXCEPTION 'invite owner forged'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT assert_true(create_invite_code() IS NOT NULL, 'authorized invite RPC creates a code');
INSERT INTO invites(code,created_by) VALUES('DIRECTSECOND',auth.uid());
SELECT assert_true((SELECT count(*)=2 FROM invites WHERE created_by=auth.uid() AND used_by IS NULL), 'RPC and direct inserts share quota');
DO $$ BEGIN
  BEGIN INSERT INTO invites(code,created_by) VALUES('DIRECTTHIRD',auth.uid()); RAISE EXCEPTION 'direct invite quota bypassed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM create_invite_code(); RAISE EXCEPTION 'RPC invite quota bypassed'; EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'You already have 2 unused invite codes.' THEN RAISE; END IF;
  END;
END $$;
SELECT assert_true((SELECT count(*)=2 FROM invites WHERE created_by=auth.uid()), 'failed invite writes leave existing codes unchanged');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=0 FROM invites), 'invite list is isolated to owner');
SELECT assert_true(create_invite_code() IS NOT NULL, 'invite quota is independent between accounts');
UPDATE messages SET is_read=true WHERE id='30000000-0000-4000-8000-000000000003';
SELECT assert_true((SELECT is_read FROM messages WHERE id='30000000-0000-4000-8000-000000000003'), 'recipient marks direct historical send read');
RESET ROLE;


SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',false);
SELECT assert_true((SELECT answers='{"old-tools":["Hand"],"note":"keep this history"}'::jsonb FROM user_bottles WHERE template_id='40000000-0000-4000-8000-000000000004'), 'migration preserves typed historical answers verbatim');
UPDATE bottle_templates SET title='historical metadata edit' WHERE id='40000000-0000-4000-8000-000000000004';
UPDATE user_bottles SET answers='{"old-tools":["Hand"],"note":"keep this history","Hand":70,"Paddle":20}';
SELECT assert_true((SELECT answers->>'Hand'='70' AND answers->>'note'='keep this history' FROM user_bottles WHERE template_id='40000000-0000-4000-8000-000000000004'), 'historical fields survive percentage reedit');
DO $$ BEGIN
  BEGIN UPDATE user_bottles SET answers='{"Hand":80}'; RAISE EXCEPTION 'historical fields erased'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN UPDATE user_bottles SET answers='{"old-tools":["Paddle"],"note":"keep this history","Hand":80}'; RAISE EXCEPTION 'historical opaque fields changed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO bottle_templates(creator_id,title,schema,usage_count) VALUES(auth.uid(),'forged counter','[{"section_name":"T","labels":["X"]}]',100); RAISE EXCEPTION 'usage counter forged'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM get_mixed_feed(NULL,'00000000-0000-4000-8000-000000000001',20,0); RAISE EXCEPTION 'anonymous mixed feed accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM get_trending_tags(); RAISE EXCEPTION 'anonymous trending tags accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- Inbox summaries apply RLS and count beyond any PostgREST response row cap.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
INSERT INTO messages(conversation_id,sender_id,content)
SELECT '20000000-0000-4000-8000-000000000001',auth.uid(),'inbox message '||n FROM generate_series(1,1205) n;
SELECT assert_true((SELECT unread_count=0 FROM get_conversation_inbox() LIMIT 1), 'sender inbox excludes own unread messages');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT unread_count=1205 AND username='test_1' FROM get_conversation_inbox() LIMIT 1), 'inbox unread count covers more than 1000 messages');
SELECT assert_true((SELECT last_message_content IS NOT NULL FROM get_conversation_inbox() LIMIT 1), 'inbox supplies latest visible message');
SELECT assert_true((SELECT count(*)=0 FROM get_conversation_inbox(31,(SELECT updated_at FROM get_conversation_inbox() LIMIT 1),'20000000-0000-4000-8000-000000000001')), 'inbox cursor excludes last row');
INSERT INTO blocks(blocker_id,blocked_id) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000001');
SELECT assert_true((SELECT count(*)=0 FROM get_conversation_inbox()), 'inbox excludes blocked conversation and preview');
DELETE FROM blocks WHERE blocker_id=auth.uid();
SELECT assert_true((SELECT count(*)=1 FROM get_conversation_inbox()), 'unblock restores inbox history');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
SELECT assert_true((SELECT count(*)=0 FROM get_conversation_inbox()), 'nonparticipant cannot see inbox summaries');
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM get_conversation_inbox(); RAISE EXCEPTION 'anonymous inbox accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- Question validation and answer-link mutation boundaries for old direct clients.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
  BEGIN INSERT INTO asks(asker_id,recipient_id,content) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000003',repeat('😀',251)); RAISE EXCEPTION 'question UTF16 overflow accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO asks(asker_id,recipient_id,content,status) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000003','forged answer','ANSWERED'); RAISE EXCEPTION 'forged new answer accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN UPDATE asks SET post_id=(SELECT id FROM posts LIMIT 1); RAISE EXCEPTION 'direct answer linkage accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO user_tag_prefs(user_id,tag,action) VALUES(auth.uid(),repeat('😀',16),'mute'); RAISE EXCEPTION 'direct preference overflow accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
-- Storage object RLS, distinct from actual Storage HTTP acceptance.
INSERT INTO storage.objects(bucket_id,name) VALUES('post-media',auth.uid()::text||'/posts/11111111-1111-4111-8111-111111111111-hd.webp');
SELECT publish_post(jsonb_build_object('caption','protected media','tags','[]'::jsonb,'visibility','private','image_url','otkr-media://post-media/'||auth.uid()::text||'/posts/11111111-1111-4111-8111-111111111111-hd.webp'));
SELECT assert_true((SELECT count(*)=1 FROM storage.objects WHERE bucket_id='post-media'), 'uploader reads own private image');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='post-media'), 'private post known object name is hidden from other user');
-- A fabricated public post cannot reopen another author's private upload.
DO $$ BEGIN
  BEGIN
    PERFORM publish_post(jsonb_build_object('caption','forged media reference','tags','[]'::jsonb,'image_url','otkr-media://post-media/00000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-hd.webp'));
    RAISE EXCEPTION 'forged media reference accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT assert_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='post-media'), 'forged image reference does not grant access');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
INSERT INTO storage.objects(bucket_id,name) VALUES('post-media',auth.uid()::text||'/posts/22222222-2222-4222-8222-222222222222-sd.webp');
INSERT INTO storage.objects(bucket_id,name) VALUES('post-media',auth.uid()::text||'/posts/22222222-2222-4222-8222-222222222222-hd.webp');
SELECT publish_post(jsonb_build_object('caption','shared media','tags','[]'::jsonb,'visibility','public','image_url','otkr-media://post-media/'||auth.uid()::text||'/posts/22222222-2222-4222-8222-222222222222-hd.webp','compressed_image_url','otkr-media://post-media/'||auth.uid()::text||'/posts/22222222-2222-4222-8222-222222222222-sd.webp'));
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=1 FROM storage.objects WHERE bucket_id='post-media'), 'signed-in user reads public-to-members media');
SELECT assert_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='post-media' AND name LIKE '%-hd.webp'), 'non-premium viewer cannot mint foreign HD image URLs');
RESET ROLE;
UPDATE profiles SET is_premium=true WHERE id='00000000-0000-4000-8000-000000000002';
SET ROLE authenticated;
SELECT assert_true((SELECT count(*)=2 FROM storage.objects WHERE bucket_id='post-media'), 'trusted premium viewer reads SD and HD for a visible post');
INSERT INTO blocks(blocker_id,blocked_id) VALUES(auth.uid(),'00000000-0000-4000-8000-000000000001');
SELECT assert_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='post-media'), 'block also hides known media objects');
DELETE FROM blocks WHERE blocker_id=auth.uid();
RESET ROLE;
UPDATE profiles SET is_premium=false WHERE id='00000000-0000-4000-8000-000000000002';
SET ROLE anon;
SELECT assert_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='post-media'), 'anonymous user cannot read new post media');
RESET ROLE;
SELECT assert_true((SELECT NOT public FROM storage.buckets WHERE id='post-media'), 'new media bucket is private');

-- Direct profile clients obey the same UTF-16 and normalization boundaries.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
UPDATE profiles SET bio='  shared biography  ',role='  Switch  ',kinks=ARRAY[' Hand ','Hand','Paddle',''] WHERE id=auth.uid();
SELECT assert_true((SELECT bio='shared biography' AND role='Switch' AND kinks=ARRAY['Hand','Paddle'] FROM profiles WHERE id=auth.uid()), 'direct profile fields are normalized consistently');
DO $$ BEGIN
  BEGIN UPDATE profiles SET username='bad name' WHERE id=auth.uid(); RAISE EXCEPTION 'direct invalid username accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN UPDATE profiles SET bio=repeat('😀',81) WHERE id=auth.uid(); RAISE EXCEPTION 'direct bio overflow accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN UPDATE profiles SET role=repeat('😀',26) WHERE id=auth.uid(); RAISE EXCEPTION 'direct role overflow accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN UPDATE profiles SET kinks=ARRAY[repeat('😀',51)] WHERE id=auth.uid(); RAISE EXCEPTION 'direct preference overflow accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
-- >1000 follows are filtered within the database, never sent in a REST URL.
SET session_replication_role=replica;
INSERT INTO auth.users(id) SELECT ('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,1205) n;
INSERT INTO profiles(id,username) SELECT ('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'load_'||n FROM generate_series(1,1205) n;
INSERT INTO follows(follower_id,following_id) SELECT '00000000-0000-4000-8000-000000000001',('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,1205) n;
INSERT INTO posts(id,author_id,caption,tags,created_at) SELECT ('60000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('50000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'following coverage',ARRAY['coverage'],'2099-01-01T00:00:00Z' FROM generate_series(1,1205) n;
SET session_replication_role=origin;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE v_total integer:=0; v_count integer; v_time timestamptz; v_id uuid;
BEGIN LOOP
  SELECT count(*) INTO v_count FROM get_following_post_ids(101,v_time,v_id,'coverage');
  EXIT WHEN v_count=0;
  v_total:=v_total+v_count;
  SELECT created_at,id INTO v_time,v_id FROM get_following_post_ids(101,v_time,v_id,'coverage') ORDER BY created_at,id LIMIT 1;
END LOOP;
PERFORM assert_true(v_total=1205,'following cursor covers all 1205 people with timestamp ties');
END $$;
INSERT INTO blocks(blocker_id,blocked_id) VALUES(auth.uid(),'50000000-0000-4000-8000-000000001205');
SELECT assert_true((SELECT count(*)=0 FROM get_following_post_ids(101,NULL,NULL,'absent')), 'following tag filter stays inside SQL');
SELECT assert_true((SELECT count(*)=0 FROM get_following_post_ids(101) WHERE id='60000000-0000-4000-8000-000000001205'), 'following RPC keeps blocked author hidden');
DELETE FROM blocks WHERE blocker_id=auth.uid();
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
SELECT assert_true((SELECT count(*)=0 FROM get_following_post_ids(101,NULL,NULL,'coverage')), 'following RPC uses caller rather than supplied viewer identity');
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM get_following_post_ids(); RAISE EXCEPTION 'anonymous following accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- Phase 1 assertions: admin isolation, bottle pinning/bottle-only posts,
-- non-anonymous asker identity, answer post deletion revert, and welcome ask notifications
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
UPDATE profiles SET role='admin' WHERE id=auth.uid();
SELECT assert_true(NOT is_admin(), 'setting profile role to admin does not grant admin access');

INSERT INTO bottle_templates(id,creator_id,title,schema)
VALUES ('40000000-0000-4000-8000-000000000011', auth.uid(), 'pin-tpl', '[{"section_name":"S","labels":["A"]}]');
INSERT INTO user_bottles(id,user_id,template_id,answers,color_hex)
VALUES ('41000000-0000-4000-8000-000000000011', auth.uid(), '40000000-0000-4000-8000-000000000011', '{"A":80}', '#9370DB');
SELECT pin_user_bottle('41000000-0000-4000-8000-000000000011');
SELECT assert_true((SELECT is_pinned FROM user_bottles WHERE id='41000000-0000-4000-8000-000000000011'), 'pin_user_bottle marks target bottle pinned');
INSERT INTO posts(author_id, user_bottle_id, caption) VALUES (auth.uid(), '41000000-0000-4000-8000-000000000011', NULL);
SELECT assert_true((SELECT count(*)=1 FROM posts WHERE user_bottle_id='41000000-0000-4000-8000-000000000011' AND caption IS NULL), 'bottle-only post without caption succeeds');

-- Named vs anonymous ask exposure + deletion revert + welcome self-ask notification suppression
INSERT INTO asks(id, recipient_id, asker_id, content, is_anonymous)
VALUES
  ('10000000-0000-4000-8000-000000000091', '00000000-0000-4000-8000-000000000002', auth.uid(), 'named question', false),
  ('10000000-0000-4000-8000-000000000092', '00000000-0000-4000-8000-000000000002', auth.uid(), 'secret question', true);
RESET ROLE;
INSERT INTO asks(id, recipient_id, asker_id, content, is_anonymous)
VALUES ('10000000-0000-4000-8000-000000000093', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'self welcome ask', true);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT assert_true((SELECT count(*)=0 FROM notifications WHERE ask_id='10000000-0000-4000-8000-000000000093'), 'self-ask icebreaker creates no ASK_RECEIVED notification');

DO $$ DECLARE v_ans_id uuid;
BEGIN
  v_ans_id := publish_post(jsonb_build_object('caption','self reply','tags','[]'::jsonb,'visibility','public'), ARRAY['10000000-0000-4000-8000-000000000093']::uuid[]);
  PERFORM assert_true((SELECT count(*)=0 FROM notifications WHERE ask_id='10000000-0000-4000-8000-000000000093' AND type='ASK_ANSWERED'), 'answering self-ask creates no ASK_ANSWERED notification');
END $$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
DO $$ DECLARE v_post_id uuid;
BEGIN
  v_post_id := publish_post(jsonb_build_object('caption','public qa answer','tags','[]'::jsonb,'visibility','public'), ARRAY['10000000-0000-4000-8000-000000000091','10000000-0000-4000-8000-000000000092']::uuid[]);
  PERFORM assert_true((SELECT asker_username='test_1' FROM answered_asks WHERE id='10000000-0000-4000-8000-000000000091'), 'named answered ask exposes asker_username');
  PERFORM assert_true((SELECT asker_username IS NULL AND asker_id IS NULL FROM answered_asks WHERE id='10000000-0000-4000-8000-000000000092'), 'anonymous answered ask hides asker identity');
  PERFORM delete_own_post(v_post_id);
  PERFORM assert_true((SELECT status='PENDING' AND post_id IS NULL FROM asks WHERE id='10000000-0000-4000-8000-000000000091'), 'deleting answer post reverts ask back to PENDING');
  PERFORM assert_true((SELECT count(*)=0 FROM notifications WHERE ask_id='10000000-0000-4000-8000-000000000091' AND type='ASK_ANSWERED'), 'deleting answer post removes dead ASK_ANSWERED notification');
END $$;
RESET ROLE;

-- Phase 2 assertions: new official bottle templates & respondents,
-- 4-level ask_permission, anonymous-preserving ask_sender_blocks, history/restore/retract/Q&A RPCs, and ask rate limits
SELECT assert_true((SELECT count(*)=2 FROM bottle_templates WHERE creator_id IS NULL AND title IN ('tpl_advanced_title', 'tpl_limits_title')), 'phase 2 seeds 2 additional official templates');

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((SELECT count(*)=1 FROM get_template_respondents('40000000-0000-4000-8000-000000000011') WHERE user_id='00000000-0000-4000-8000-000000000001'), 'get_template_respondents returns non-blocked respondents with their answers');

-- 4-level ask_permission + ask_prompt
UPDATE profiles SET ask_permission='mutuals', ask_prompt='Follow each other first' WHERE id=auth.uid();
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
SELECT assert_true((SELECT NOT can_ask AND ask_permission='mutuals' AND ask_prompt='Follow each other first' FROM get_ask_profile('test_2')), 'get_ask_profile enforces mutuals permission accurately');
DO $$ BEGIN
  BEGIN
    INSERT INTO asks(recipient_id, asker_id, content) VALUES('00000000-0000-4000-8000-000000000002', auth.uid(), 'blocked by mutuals policy');
    RAISE EXCEPTION 'mutuals ask_permission bypassed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
UPDATE profiles SET ask_permission='followers' WHERE id=auth.uid();
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
INSERT INTO follows(follower_id, following_id) VALUES(auth.uid(), '00000000-0000-4000-8000-000000000002');
SELECT assert_true((SELECT can_ask FROM get_ask_profile('test_2')), 'follower passes followers-only ask_permission');

INSERT INTO asks(id, recipient_id, asker_id, content, is_anonymous)
VALUES ('10000000-0000-4000-8000-000000000095', '00000000-0000-4000-8000-000000000002', auth.uid(), 'retractable ask', true);
SELECT assert_true((SELECT status='PENDING' FROM get_sent_asks() WHERE id='10000000-0000-4000-8000-000000000095'), 'get_sent_asks shows pending outgoing question');
SELECT retract_ask('10000000-0000-4000-8000-000000000095');
SELECT assert_true((SELECT count(*)=0 FROM get_sent_asks() WHERE id='10000000-0000-4000-8000-000000000095'), 'retract_ask deletes pending outgoing question');

-- Anonymous block & report preserves sender anonymity while shielding recipient
INSERT INTO asks(id, recipient_id, asker_id, content, is_anonymous)
VALUES ('10000000-0000-4000-8000-000000000096', '00000000-0000-4000-8000-000000000002', auth.uid(), 'harassing anon msg', true);

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true((block_anonymous_asker('10000000-0000-4000-8000-000000000096', 'harassment', 'repeated spam'))->>'blocked'='true'
  AND (block_anonymous_asker('10000000-0000-4000-8000-000000000096', NULL, NULL))->>'reported'='false', 'block_anonymous_asker blocks and files one report');
SELECT assert_true((SELECT count(*)=0 FROM get_own_blocks()), 'anonymous ask block does not leak sender into public blocks table');
SELECT assert_true((SELECT source_preview='harassing anon msg' FROM get_ask_blocks() WHERE source_ask_id='10000000-0000-4000-8000-000000000096'), 'get_ask_blocks exposes only preview snippet');
SELECT assert_true((SELECT count(*)=0 FROM get_inbox_asks() WHERE id='10000000-0000-4000-8000-000000000096'), 'blocked ask disappears from pending inbox');

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
SELECT assert_true(NOT users_can_interact('00000000-0000-4000-8000-000000000002'), 'ask_sender_blocks stops blocked anonymous sender from interacting with recipient');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
SELECT assert_true(users_can_interact('00000000-0000-4000-8000-000000000003'), 'recipient experiences zero side-channel reveal when checking harasser profile');

SELECT unblock_anonymous_asker((SELECT id FROM get_ask_blocks() LIMIT 1));
SELECT assert_true((SELECT count(*)=0 FROM get_ask_blocks()), 'unblock_anonymous_asker removes block entry');

-- History, restore, answered Q&A tab, and rate-limit trigger
SELECT reject_ask('10000000-0000-4000-8000-000000000091');
SELECT assert_true((SELECT status='REJECTED' FROM get_inbox_history('REJECTED') WHERE id='10000000-0000-4000-8000-000000000091'), 'get_inbox_history lists rejected asks');
SELECT restore_ask('10000000-0000-4000-8000-000000000091');
SELECT assert_true((SELECT count(*)=1 FROM get_inbox_asks() WHERE id='10000000-0000-4000-8000-000000000091'), 'restore_ask moves rejected ask back to PENDING');

DO $$ DECLARE v_qa_post uuid;
BEGIN
  v_qa_post := publish_post(jsonb_build_object('caption','qa tab post','tags','[]'::jsonb,'visibility','public'), ARRAY['10000000-0000-4000-8000-000000000091']::uuid[]);
  PERFORM assert_true((SELECT status='ANSWERED' AND post_id=v_qa_post FROM get_inbox_history('ANSWERED') WHERE id='10000000-0000-4000-8000-000000000091'), 'get_inbox_history shows answered ask and answer post');
  PERFORM assert_true((SELECT count(*)=1 FROM get_profile_qa_post_ids('00000000-0000-4000-8000-000000000002') WHERE id=v_qa_post), 'get_profile_qa_post_ids returns profile Q&A post');
END $$;

-- Rate limit: 6th recent question from same asker to same recipient fails
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
INSERT INTO asks(recipient_id, asker_id, content) VALUES ('00000000-0000-4000-8000-000000000002', auth.uid(), 'q2');
INSERT INTO asks(recipient_id, asker_id, content) VALUES ('00000000-0000-4000-8000-000000000002', auth.uid(), 'q3');
INSERT INTO asks(recipient_id, asker_id, content) VALUES ('00000000-0000-4000-8000-000000000002', auth.uid(), 'q4');
DO $$ BEGIN
  BEGIN
    INSERT INTO asks(recipient_id, asker_id, content) VALUES ('00000000-0000-4000-8000-000000000002', auth.uid(), 'q5 burst');
    RAISE EXCEPTION 'ask per-pair rate limit bypassed';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;
RESET ROLE;

-- Phase 3 assertions: push token cleanup isolation + admin report moderation RPCs & anonymous ask privacy
SET session_replication_role = replica;
INSERT INTO auth.users(id, email) VALUES
  ('00000000-0000-4000-8000-000000000098', 'banned_parent@example.com'),
  ('00000000-0000-4000-8000-000000000099', 'banned_child@example.com');
INSERT INTO profiles(id, username, invited_by, push_token) VALUES
  ('00000000-0000-4000-8000-000000000098', 'mod_target_parent', NULL, 'ExponentPushToken[dead-legacy]'),
  ('00000000-0000-4000-8000-000000000099', 'mod_target_child', '00000000-0000-4000-8000-000000000098', 'ExponentPushToken[alive-token]');
SET session_replication_role = origin;
INSERT INTO push_tokens(user_id, token, platform) VALUES
  ('00000000-0000-4000-8000-000000000098', 'ExponentPushToken[dead-legacy]', 'expo'),
  ('00000000-0000-4000-8000-000000000099', 'ExponentPushToken[alive-token]', 'expo');

-- Prepare reportable targets: a post, a bottle template, an anonymous ask, and a user report
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000098',false);
INSERT INTO posts(id, author_id, caption, visibility) VALUES
  ('90000000-0000-4000-8000-000000000001', auth.uid(), 'abusive post content', 'public');
INSERT INTO bottle_templates(id, creator_id, title, description, is_public, schema) VALUES
  ('90000000-0000-4000-8000-000000000002', auth.uid(), 'bad public tpl', 'bad desc', true, '[{"section_name":"S","labels":["A"]}]');
INSERT INTO follows(follower_id, following_id) VALUES (auth.uid(), '00000000-0000-4000-8000-000000000002');
INSERT INTO asks(id, recipient_id, asker_id, content, is_anonymous) VALUES
  ('90000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', auth.uid(), 'anonymous toxic ask', true);
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
INSERT INTO reports(id, reporter_id, target_type, target_id, reason, status) VALUES
  ('91000000-0000-4000-8000-000000000001', auth.uid(), 'post', '90000000-0000-4000-8000-000000000001', 'Harassment', 'pending'),
  ('91000000-0000-4000-8000-000000000002', auth.uid(), 'bottle_template', '90000000-0000-4000-8000-000000000002', 'inappropriate_template', 'pending'),
  ('91000000-0000-4000-8000-000000000003', auth.uid(), 'ask', '90000000-0000-4000-8000-000000000003', 'harassment', 'pending'),
  ('91000000-0000-4000-8000-000000000004', auth.uid(), 'user', '00000000-0000-4000-8000-000000000098', 'Spam', 'pending');
RESET ROLE;

-- Non-admin authenticated user must be rejected from admin RPCs, moderation_actions, and token cleanup
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
  BEGIN
    PERFORM admin_list_reports(NULL, NULL, 10, NULL, NULL);
    RAISE EXCEPTION 'non-admin listed reports';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM admin_resolve_report('91000000-0000-4000-8000-000000000001', 'resolved', 'delete_post', NULL);
    RAISE EXCEPTION 'non-admin resolved report';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM cleanup_invalid_push_tokens(ARRAY['ExponentPushToken[dead-legacy]']);
    RAISE EXCEPTION 'authenticated caller executed service-only push cleanup';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT assert_true((SELECT count(*)=0 FROM moderation_actions), 'non-admin sees zero moderation_actions rows');
RESET ROLE;

-- Service role cleans up only dead push tokens
SELECT assert_true(cleanup_invalid_push_tokens(ARRAY['ExponentPushToken[dead-legacy]']) = 1, 'cleanup_invalid_push_tokens removes dead token');
SELECT assert_true((SELECT push_token IS NULL FROM profiles WHERE id='00000000-0000-4000-8000-000000000098'), 'cleanup_invalid_push_tokens clears legacy profiles.push_token');
SELECT assert_true((SELECT count(*)=1 FROM push_tokens WHERE token='ExponentPushToken[alive-token]'), 'cleanup_invalid_push_tokens keeps valid tokens');

-- Grant admin privilege to test_1 in admin_users and verify moderation loop
INSERT INTO admin_users(user_id) VALUES ('00000000-0000-4000-8000-000000000001');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
SELECT assert_true(is_admin(), 'admin_users membership enables is_admin()');
SELECT assert_true((SELECT count(*)=1 FROM admin_list_reports('pending', 'ask', 10, NULL, NULL) WHERE id='91000000-0000-4000-8000-000000000003')
  AND NOT EXISTS (SELECT 1 FROM admin_list_reports('pending', 'ask', 10, NULL, NULL) r WHERE r.status <> 'pending' OR r.target_type <> 'ask'), 'admin_list_reports filters by status and target_type');
SELECT assert_true((SELECT target_is_anonymous AND target_author_id IS NULL AND target_author_username IS NULL AND target_preview='anonymous toxic ask'
  FROM admin_list_reports(NULL, 'ask', 10, NULL, NULL) WHERE id='91000000-0000-4000-8000-000000000003'),
  'admin_list_reports masks anonymous ask sender identity while exposing snippet');

-- Delete reported post, archive template, block anonymous ask sender, and ban user + downstream
SELECT assert_true((admin_resolve_report('91000000-0000-4000-8000-000000000001', 'resolved', 'delete_post', 'removed violation'))->>'action' = 'delete_post', 'admin_resolve_report deletes post');
SELECT assert_true((admin_resolve_report('91000000-0000-4000-8000-000000000002', 'resolved', 'archive_template', 'archived template'))->>'action' = 'archive_template', 'admin_resolve_report archives template');
SELECT assert_true((admin_resolve_report('91000000-0000-4000-8000-000000000003', 'resolved', 'block_ask_sender', 'blocked anonymous sender'))->>'action' = 'block_ask_sender', 'admin_resolve_report blocks anonymous ask sender');
SELECT assert_true((admin_resolve_report('91000000-0000-4000-8000-000000000004', 'resolved', 'ban_user', 'banned account tree'))->>'action' = 'ban_user', 'admin_resolve_report bans target user and downstream');

SELECT assert_true((SELECT count(*)=4 FROM moderation_actions WHERE admin_id='00000000-0000-4000-8000-000000000001'), 'admin sees all 4 moderation_actions audit records');
RESET ROLE;

SELECT assert_true((SELECT count(*)=0 FROM posts WHERE id='90000000-0000-4000-8000-000000000001'), 'reported post is deleted');
SELECT assert_true((SELECT archived_at IS NOT NULL AND NOT is_public FROM bottle_templates WHERE id='90000000-0000-4000-8000-000000000002'), 'reported template is archived and unpublished');
SELECT assert_true((SELECT status='REJECTED' FROM asks WHERE id='90000000-0000-4000-8000-000000000003'), 'reported anonymous ask is rejected');
SELECT assert_true((SELECT count(*)=1 FROM ask_sender_blocks WHERE recipient_id='00000000-0000-4000-8000-000000000002' AND blocked_sender_id='00000000-0000-4000-8000-000000000098'), 'anonymous ask sender is blocked in ask_sender_blocks');
SELECT assert_true((SELECT is_banned FROM profiles WHERE id='00000000-0000-4000-8000-000000000098')
  AND (SELECT is_banned FROM profiles WHERE id='00000000-0000-4000-8000-000000000099'), 'ban_user cascades to downstream invited accounts');
SELECT assert_true((SELECT count(*)=2 FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('push_on_notification_insert', 'push_on_message_insert')), 'push webhook triggers exist on notifications and messages');
DELETE FROM admin_users WHERE user_id='00000000-0000-4000-8000-000000000001';

-- Exercise the recommendation RPC as the signed-in home feed calls it.
BEGIN;
SET LOCAL session_replication_role = replica;
WITH users AS (
  INSERT INTO auth.users(id)
  SELECT ('fa000000-0000-4000-8000-00000000000' || n)::uuid FROM generate_series(1,4) n
  RETURNING id
)
INSERT INTO profiles(id,username) SELECT id,'feed_test_' || right(id::text,1) FROM users;
INSERT INTO follows(follower_id,following_id) VALUES
  ('fa000000-0000-4000-8000-000000000001','fa000000-0000-4000-8000-000000000003');
INSERT INTO blocks(blocker_id,blocked_id) VALUES
  ('fa000000-0000-4000-8000-000000000004','fa000000-0000-4000-8000-000000000001');
INSERT INTO posts(id,author_id,caption,visibility,tags,created_at,likes_count)
SELECT ('fe000000-0000-4000-8000-00000000000' || n)::uuid,
  ('fa000000-0000-4000-8000-00000000000' || author)::uuid,
  'feed test ' || n, visibility::post_visibility, ARRAY[tag], now() - age, likes
FROM (VALUES
  (1,2,'public','feed_test',interval '2 days',20),
  (2,2,'public','feed_test',interval '1 day',0),
  (3,2,'public','feed_test',interval '1 day',0),
  (4,2,'public','other_tag',interval '1 day',0),
  (5,2,'private','feed_test',interval '1 day',0),
  (6,2,'public','feed_test',interval '8 days',0),
  (7,1,'public','feed_test',interval '1 day',0),
  (8,3,'public','feed_test',interval '1 day',0),
  (9,4,'public','feed_test',interval '1 day',0)
) AS fixture(n,author,visibility,tag,age,likes);
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fa000000-0000-4000-8000-000000000001',true);
DO $$
DECLARE
  first_post uuid := 'fe000000-0000-4000-8000-000000000001';
  second_post uuid := 'fe000000-0000-4000-8000-000000000003';
  third_post uuid := 'fe000000-0000-4000-8000-000000000002';
  cursor_time timestamptz;
BEGIN
  PERFORM assert_true(EXISTS (SELECT 1 FROM get_for_you_feed_ids(p_limit => 31)
    WHERE post_id = first_post), 'home feed loads without a tag or cursor');
  PERFORM assert_true((SELECT array_agg(post_id ORDER BY ordinality)
    FROM get_for_you_feed_ids(p_limit => 31, p_tag => 'FEED_TEST') WITH ORDINALITY)
    = ARRAY[first_post,second_post,third_post], 'recommendations retain score order and visibility filters');
  SELECT created_at INTO STRICT cursor_time FROM get_for_you_feed_ids(p_limit => 1, p_tag => 'feed_test');
  PERFORM assert_true((SELECT post_id = second_post
    FROM get_for_you_feed_ids(1, cursor_time, first_post, 'feed_test')),
    'a newer lower-scoring post remains eligible on the next page');
  SELECT created_at INTO STRICT cursor_time
    FROM get_for_you_feed_ids(1, cursor_time, first_post, 'feed_test');
  PERFORM assert_true((SELECT post_id = third_post
    FROM get_for_you_feed_ids(1, cursor_time, second_post, 'feed_test')),
    'the ID breaks ties at the same recommendation score and timestamp');
  PERFORM assert_true(NOT EXISTS (SELECT 1 FROM get_for_you_feed_ids(1, cursor_time, third_post, 'feed_test')),
    'the last recommendation ends pagination without repeating posts');
  PERFORM assert_true((SELECT post_id = first_post
    FROM get_for_you_feed_ids(1, cursor_time - interval '12 hours',
      'fe000000-0000-4000-8000-000000000010', 'feed_test')),
    'a missing cursor post still allows older recommendations');
END $$;
ROLLBACK;

-- Multi-image posts (1..9 media), reblog inheritance, storage RLS on media[1..8], and multi-file delete cleanup.
BEGIN;
SET LOCAL session_replication_role = replica;
INSERT INTO auth.users(id) VALUES
  ('aa000000-0000-4000-8000-000000000001'),
  ('aa000000-0000-4000-8000-000000000002');
INSERT INTO public.profiles(id, username, is_premium) VALUES
  ('aa000000-0000-4000-8000-000000000001', 'gallery_author', false),
  ('aa000000-0000-4000-8000-000000000002', 'gallery_viewer', false);
INSERT INTO storage.objects(bucket_id, name) VALUES
  ('post-media', 'aa000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-hd.webp'),
  ('post-media', 'aa000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-sd.webp'),
  ('post-media', 'aa000000-0000-4000-8000-000000000001/posts/22222222-2222-4222-8222-222222222222-hd.webp'),
  ('post-media', 'aa000000-0000-4000-8000-000000000001/posts/22222222-2222-4222-8222-222222222222-sd.webp'),
  ('post-media', 'aa000000-0000-4000-8000-000000000001/posts/33333333-3333-4333-8333-333333333333-hd.webp'),
  ('post-media', 'aa000000-0000-4000-8000-000000000001/posts/33333333-3333-4333-8333-333333333333-sd.webp');
SET LOCAL session_replication_role = origin;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aa000000-0000-4000-8000-000000000001', true);
SELECT set_config('gallery.post_id', public.publish_post(jsonb_build_object(
  'caption', 'three image gallery',
  'tags', '["gallery"]'::jsonb,
  'visibility', 'public',
  'media', jsonb_build_array(
    jsonb_build_object('image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-hd.webp', 'compressed_image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-sd.webp', 'width', 1200, 'height', 900),
    jsonb_build_object('image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/22222222-2222-4222-8222-222222222222-hd.webp', 'compressed_image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/22222222-2222-4222-8222-222222222222-sd.webp', 'width', 800, 'height', 1000),
    jsonb_build_object('image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/33333333-3333-4333-8333-333333333333-hd.webp', 'compressed_image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/33333333-3333-4333-8333-333333333333-sd.webp', 'width', 640, 'height', 640)
  )
))::text, true);

SELECT assert_true((
  SELECT jsonb_array_length(media) = 3
    AND image_url = 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/11111111-1111-4111-8111-111111111111-hd.webp'
    AND width = 1200 AND height = 900
  FROM public.posts WHERE id = current_setting('gallery.post_id')::uuid
), 'publish_post stores full media array and syncs lead columns');

-- Reject >9 media items and foreign ownership
DO $$ BEGIN
  BEGIN
    PERFORM public.publish_post(jsonb_build_object(
      'tags', '[]'::jsonb,
      'media', (SELECT jsonb_agg(jsonb_build_object('image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000001/posts/' || n || '-hd.webp')) FROM generate_series(1,10) n)
    ));
    RAISE EXCEPTION 'accepted >9 images';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.publish_post(jsonb_build_object(
      'tags', '[]'::jsonb,
      'media', jsonb_build_array(jsonb_build_object('image_url', 'otkr-media://post-media/aa000000-0000-4000-8000-000000000002/posts/11111111-1111-4111-8111-111111111111-hd.webp'))
    ));
    RAISE EXCEPTION 'accepted foreign media ownership';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Viewer checks Storage RLS across all 3 images (SD allowed, HD blocked for non-premium, HD allowed for premium)
SELECT set_config('request.jwt.claim.sub', 'aa000000-0000-4000-8000-000000000002', true);
SELECT assert_true((
  SELECT count(*) = 3 FROM storage.objects
  WHERE bucket_id = 'post-media' AND name LIKE 'aa000000-0000-4000-8000-000000000001/posts/%'
), 'non-premium viewer can read all 3 SD variants in storage.objects');

-- Reblog inherits full 3-image media array and delete_own_post on reblog returns empty media
SELECT set_config('gallery.reblog_id', public.publish_post(jsonb_build_object(
  'caption', 'reblogged gallery',
  'tags', '[]'::jsonb,
  'parent_post_id', current_setting('gallery.post_id')
))::text, true);
SELECT assert_true((
  SELECT jsonb_array_length(media) = 3 FROM public.posts WHERE id = current_setting('gallery.reblog_id')::uuid
), 'reblog inherits full media array');
SELECT assert_true((
  SELECT jsonb_array_length((public.delete_own_post(current_setting('gallery.reblog_id')::uuid))->'media') = 0
), 'deleting reblog returns empty media cleanup list');

RESET ROLE;
UPDATE public.profiles SET is_premium = true WHERE id = 'aa000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aa000000-0000-4000-8000-000000000002', true);
SELECT assert_true((
  SELECT count(*) = 6 FROM storage.objects
  WHERE bucket_id = 'post-media' AND name LIKE 'aa000000-0000-4000-8000-000000000001/posts/%'
), 'premium viewer can read all 6 HD+SD variants across media[0..2]');

-- Author deletes original gallery post and receives all 3 media entries for storage cleanup
SELECT set_config('request.jwt.claim.sub', 'aa000000-0000-4000-8000-000000000001', true);
SELECT assert_true((
  SELECT jsonb_array_length((public.delete_own_post(current_setting('gallery.post_id')::uuid))->'media') = 3
), 'delete_own_post on original returns all 3 media items');

-- Post edit RPC updates caption/tags/search_vector cleanly without referencing nonexistent fts,
-- writes post_edit_history under RLS, and restricts private post history from non-owners.
SELECT set_config('edit.post_id', public.publish_post(jsonb_build_object(
  'caption', 'initial draft text',
  'tags', '["Initial"]'::jsonb,
  'visibility', 'private'
))::text, true);
SELECT public.edit_post(current_setting('edit.post_id')::uuid, 'updated searchable body', ARRAY['OTK', 'Edited', 'otk']);
SELECT assert_true((
  SELECT caption = 'updated searchable body'
    AND tags = ARRAY['otk', 'edited']
    AND edited_at IS NOT NULL
    AND search_vector @@ websearch_to_tsquery('simple', 'searchable')
  FROM public.posts WHERE id = current_setting('edit.post_id')::uuid
), 'edit_post updates caption, normalized tags, edited_at, and generated search_vector');
SELECT assert_true((
  SELECT count(*) = 1 FROM public.post_edit_history WHERE post_id = current_setting('edit.post_id')::uuid
) AND EXISTS (
  SELECT 1 FROM public.post_edit_history
  WHERE post_id = current_setting('edit.post_id')::uuid
    AND caption = 'initial draft text'
    AND tags = ARRAY['initial']
), 'edit_post records previous state in post_edit_history');
SELECT set_config('request.jwt.claim.sub', 'aa000000-0000-4000-8000-000000000002', true);
SELECT assert_true((
  SELECT count(*) = 0 FROM public.post_edit_history WHERE post_id = current_setting('edit.post_id')::uuid
), 'non-owner cannot view edit history of private post');
DO $$ BEGIN
  BEGIN
    PERFORM public.edit_post(current_setting('edit.post_id')::uuid, 'hijacked', '{}');
    RAISE EXCEPTION 'non-owner edited post';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
