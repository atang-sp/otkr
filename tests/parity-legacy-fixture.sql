-- Synthetic historical rows loaded before the new parity migrations.
SET session_replication_role = replica;
INSERT INTO auth.users(id) VALUES('00000000-0000-4000-8000-000000000004');
INSERT INTO public.profiles(id,username) VALUES('00000000-0000-4000-8000-000000000004','test_legacy');
INSERT INTO public.bottle_templates(id,creator_id,title,schema,is_public,usage_count)
VALUES('40000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000004','historical','[{"id":"old-tools","type":"tags","label":"Tools","options":["Hand","Paddle"]}]',false,1);
INSERT INTO public.user_bottles(user_id,template_id,answers,color_hex)
VALUES('00000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000004','{"old-tools":["Hand"],"note":"keep this history"}','#9370DB');
SET session_replication_role = origin;
