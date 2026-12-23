begin;
select no_plan();

create schema tests;
create table tests.kv (k text primary key, v text);
grant usage on schema tests to anon, authenticated;
grant all on tests.kv to authenticated;
create function tests.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.get(key text) returns uuid language sql stable as
  $$ select v::uuid from tests.kv where k = key $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('30000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
-- The id of the viewer's thread with person n.
create function tests.tid(n int) returns uuid language sql stable as
  $$ select (public.get_dm(tests.uid(n)) -> 'thread' ->> 'id')::uuid $$;
-- Message bodies of the viewer's conversation with person n, newest first.
create function tests.bodies(n int) returns text language sql stable as
  $$ select coalesce(string_agg(m ->> 'body', ',' order by o), '') from jsonb_array_elements(public.get_dm(tests.uid(n)) -> 'messages') with ordinality t(m, o) $$;
create function tests.unread(n int) returns int language sql stable as
  $$ select (public.get_dm(tests.uid(n)) -> 'thread' ->> 'unread')::int $$;
-- A finished message upload for the current user; leaves the session acting as that user.
create function tests.ready(me int, recipient int, kind text default 'image/png') returns uuid language plpgsql as $$
declare id uuid;
begin
  id := (public.begin_dm_upload(tests.uid(recipient), kind, 1000, case when kind = 'video/mp4' then 5000 end, null, null, gen_random_uuid()))->>'mediaId';
  reset role;
  perform public.complete_upload(id, 900, case when kind = 'video/mp4' then 5000 end);
  perform tests.act_as(me);
  return id;
end $$;
create function tests.can_read(who int, key text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform tests.act_as(who);
  r := bubble_media.can_read(key);
  reset role;
  return r;
end $$;
create function tests.path(media uuid) returns text language sql security definer as
  $$ select object_key from bubble_private.media_objects where id = media $$;
create function tests.pair(a int, b int) returns uuid language sql security definer as
  $$ select id from bubble_private.dm_threads where user_a = least(tests.uid(a), tests.uid(b)) and user_b = greatest(tests.uid(a), tests.uid(b)) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob, 3 Cara (alone in her own bubble), 4 Dan (removed later), 5 Erin (also in Hiking with Alice)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now()
  from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'erin')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Erin')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Elsewhere', tests.uid(3)),
  ('b0000000-0000-4000-8000-000000000003', 'Hiking', tests.uid(1));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001'), ('other', 'b0000000-0000-4000-8000-000000000002'),
  ('hiking', 'b0000000-0000-4000-8000-000000000003');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member'),
  (tests.get('bubble'), tests.uid(4), 'member'), (tests.get('bubble'), tests.uid(5), 'member'),
  (tests.get('other'), tests.uid(3), 'admin'),
  (tests.get('hiking'), tests.uid(1), 'admin'), (tests.get('hiking'), tests.uid(5), 'member');

-- Sending ---------------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.get_dm(tests.uid(1)) -> 'thread' ->> 'id', null, 'a conversation can be opened before the first message');
select is(public.get_dm(tests.uid(1)) -> 'thread' ->> 'canSend', 'true', 'people who share a bubble can send');
select is(public.send_dm(tests.uid(1), '  Hi Alice  ', tests.req(1)) -> 'message' ->> 'seq', '1', 'the first message is number 1');
select is(public.send_dm(tests.uid(1), '  Hi Alice  ', tests.req(1)) -> 'message' ->> 'seq', '1', 'a retry returns the original message');
select is(tests.bodies(1), 'Hi Alice', 'the retry did not add another message, and the text is trimmed');
select throws_ilike($$select public.send_dm(tests.uid(1), 'Other', tests.req(1))$$, '%different input%',
  'reusing a request id with other text is rejected');
select is(public.send_dm(tests.uid(1), 'Second', tests.req(2)) -> 'message' ->> 'seq', '2', 'messages are numbered in order');
select is(tests.unread(1), 0, 'your own messages are read');
select throws_ilike($$select public.send_dm(tests.uid(1), '   ', tests.req(3))$$, 'Use 1–2000%', 'an empty message is rejected');
select throws_ilike($$select public.send_dm(tests.uid(1), repeat('x', 2001), tests.req(3))$$, 'Use 1–2000%', 'a long message is rejected');
select throws_ilike($$select public.send_dm(tests.uid(2), 'Me', tests.req(3))$$, 'Choose someone else%', 'you cannot message yourself');
select throws_ilike($$select public.send_dm(tests.uid(3), 'Hello?', tests.req(3))$$, '%can''t send messages%',
  'a person you share no bubble with cannot be messaged');
select throws_ilike($$select public.get_dm(tests.uid(3))$$, 'Person not found%', 'and cannot even be opened');
select tests.act_as(3);
select throws_ilike($$select public.send_dm(tests.uid(2), 'Hello?', tests.req(3))$$, '%can''t send messages%', 'strangers cannot message in');
reset role;
select is((select count(*)::int from bubble_private.dm_threads), 1, 'refused messages created no threads');

-- Reading and unread counts ---------------------------------------------------------------------------------
select tests.act_as(1);
select is(tests.bodies(2), 'Second,Hi Alice', 'messages come newest first');
select is(tests.unread(2), 2, 'the recipient has two unread messages');
select is(public.list_dms() ->> 'unreadTotal', '2', 'the unread total counts every conversation');
select is(public.get_home() ->> 'unreadMessages', '2', 'Home reports the unread total');
select is(public.get_home() -> 'recent' -> 0 ->> 'source', 'dm', 'a conversation appears among recent threads');
select is(public.get_home() -> 'recent' -> 0 -> 'thread' -> 'other' ->> 'displayName', 'Bob', 'labelled with the other person');
select is(public.mark_read(tests.tid(2), 1) -> 'thread' ->> 'unread', '1', 'reading up to message 1 leaves one unread');
select is(public.mark_read(tests.tid(2), 0) -> 'thread' ->> 'unread', '1', 'the read cursor never moves back');
select is(public.mark_read(tests.tid(2), 99) -> 'thread' ->> 'unread', '0', 'and never past the newest message');
select is(public.mark_read(tests.tid(2), 2) ->> 'unreadTotal', '0', 'the unread total follows');
select throws_ilike($$select public.mark_read(tests.tid(2), -1)$$, 'Choose a message%', 'a negative cursor is rejected');
select tests.act_as(2);
select is(tests.unread(1), 0, 'the sender is unaffected by the recipient reading');

-- Paging ---------------------------------------------------------------------------------------------------------
select public.send_dm(tests.uid(1), 'Third', tests.req(4));
select public.send_dm(tests.uid(1), 'Fourth', tests.req(5));
select is(public.get_dm(tests.uid(1), null, 2) ->> 'nextBefore', '3', 'a page of two says where the next one starts');
select is((select string_agg(m ->> 'body', ',') from jsonb_array_elements(public.get_dm(tests.uid(1), null, 2) -> 'messages') m),
  'Fourth,Third', 'the first page is the newest two');
select is((select string_agg(m ->> 'body', ',') from jsonb_array_elements(public.get_dm(tests.uid(1), 3, 2) -> 'messages') m),
  'Second,Hi Alice', 'the next page continues back in time');
select is(public.get_dm(tests.uid(1), 3, 2) ->> 'nextBefore', null, 'and the start of the conversation has no next page');

-- Admins and outsiders get no access to a conversation ------------------------------------------------------------
select tests.act_as(2);
select public.send_dm(tests.uid(4), 'Secret for Dan', tests.req(6));
select tests.act_as(1);
select is(tests.bodies(4), '', 'a bubble admin sees nothing of a conversation they are not in');
select throws_ok($$select count(*) from bubble_private.messages$$, '42501', null, 'messages are not readable through the Data API');
select is(jsonb_array_length(public.list_dms() -> 'items'), 1, 'the admin lists only their own conversation');
select throws_ilike(format($$select public.mark_read(%L, 1)$$, tests.pair(2, 4)), 'Conversation not found%',
  'and cannot touch the read state of a conversation they are not in');

-- Listing ----------------------------------------------------------------------------------------------------------
select tests.act_as(2);
select public.send_dm(tests.uid(5), 'Hi Erin', tests.req(7));
select is(jsonb_array_length(public.list_dms(null, null, 2) -> 'items'), 2, 'a page holds the requested number of conversations');
select isnt(public.list_dms(null, null, 2) -> 'nextCursor', 'null'::jsonb, 'and says there is another page');
select is(public.list_dms(null, null, 2) -> 'items' -> 0 -> 'other' ->> 'displayName', 'Erin', 'the newest conversation is first');
select is(public.list_dms(null, null, 2) -> 'items' -> 0 -> 'lastMessage' ->> 'body', 'Hi Erin', 'with its last message');
select is(jsonb_array_length(public.list_dms((public.list_dms(null, null, 2) -> 'nextCursor' ->> 'createdAt')::timestamptz,
  (public.list_dms(null, null, 2) -> 'nextCursor' ->> 'id')::uuid, 2) -> 'items'), 1, 'the next page has the rest');
select is(public.list_dms((public.list_dms(null, null, 2) -> 'nextCursor' ->> 'createdAt')::timestamptz,
  (public.list_dms(null, null, 2) -> 'nextCursor' ->> 'id')::uuid, 2) -> 'nextCursor', 'null'::jsonb, 'and ends the list');
select is((select string_agg(c ->> 'displayName', ',') from jsonb_array_elements(public.list_contacts()) c), 'Alice,Dan,Erin',
  'contacts are the people you share a bubble with');
select tests.act_as(3);
select is(public.list_contacts(), '[]'::jsonb, 'someone alone in their bubble has no contacts');
select is(public.list_dms() -> 'items', '[]'::jsonb, 'and no conversations');

-- Blocking -----------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select throws_ilike($$select public.set_block(tests.uid(3), true)$$, 'Person not found%', 'only people you know can be blocked');
select throws_ilike($$select public.set_block(tests.uid(1), true)$$, 'Choose someone else%', 'you cannot block yourself');
select is(public.set_block(tests.uid(2), true) ->> 'blockedByMe', 'true', 'blocking is recorded');
select is(public.set_block(tests.uid(2), true) ->> 'blockedByMe', 'true', 'and repeating it is harmless');
select throws_ilike($$select public.send_dm(tests.uid(2), 'Still there?', tests.req(8))$$, '%can''t send messages%', 'the blocker cannot send');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'blockedByMe', 'true', 'the blocker is told');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'canSend', 'false', 'and cannot send');
select is(tests.bodies(2), 'Fourth,Third,Second,Hi Alice', 'history stays readable');
select tests.act_as(2);
select throws_ilike($$select public.send_dm(tests.uid(1), 'Hello?', tests.req(8))$$, '%can''t send messages%', 'the blocked person cannot send');
select is(public.get_dm(tests.uid(1)) -> 'thread' ->> 'blockedByMe', 'false', 'and is not told who blocked');
select is(public.get_dm(tests.uid(1)) -> 'thread' ->> 'canSend', 'false', 'only that sending is off');
select tests.act_as(1);
select is(public.set_block(tests.uid(2), false) ->> 'blockedByMe', 'false', 'unblocking works');
select is(public.send_dm(tests.uid(2), 'Welcome back', tests.req(8)) -> 'message' ->> 'seq', '5', 'and sending resumes where it left off');

-- Private replies -----------------------------------------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'hikepost', public.create_post(tests.get('hiking'), 'update', 'Trail on Sunday', tests.req(24)) ->> 'id';
insert into tests.kv select 'post', public.create_post(tests.get('bubble'), 'update', 'Anyone fancy a ride on Saturday?', tests.req(20)) ->> 'id';
insert into tests.kv select 'reply', public.add_reply(tests.get('post'), null, 'I can drive', tests.req(21)) ->> 'id';
select tests.act_as(2);
insert into tests.kv select 'erinpost', public.create_post(tests.get('bubble'), 'update', 'Bob''s own post', tests.req(22)) ->> 'id';
select is(public.send_dm(tests.uid(1), 'Can I get a lift?', tests.req(9), tests.get('post')) -> 'message' -> 'source' ->> 'excerpt',
  'Anyone fancy a ride on Saturday?', 'a private reply carries the post it answers');
select is(public.get_post(tests.get('post')) -> 'post' ->> 'replyCount', '1', 'and adds no reply to the group');
select is(public.send_dm(tests.uid(1), 'Where from?', tests.req(10), null, tests.get('reply')) -> 'message' -> 'source' ->> 'kind', 'reply',
  'a private reply can answer a reply');
select throws_ilike(format($$select public.send_dm(tests.uid(1), 'x', tests.req(11), %L)$$, tests.get('erinpost')),
  'Choose a post or reply written by this person%', 'the post must be written by the recipient');
select throws_ilike(format($$select public.send_dm(tests.uid(1), 'x', tests.req(11), %L, %L)$$, tests.get('post'), tests.get('reply')),
  'Choose one post or reply%', 'only one source can be named');
select throws_ilike(format($$select public.send_dm(tests.uid(1), 'x', tests.req(11), %L)$$, gen_random_uuid()),
  'Post not found%', 'an unknown post is rejected');
select throws_ilike(format($$select public.send_dm(tests.uid(1), 'x', tests.req(11), %L)$$, tests.get('hikepost')),
  'Post not found%', 'a post in a bubble you are not in cannot be named');
select tests.act_as(1);
select is((public.get_dm(tests.uid(2)) -> 'messages' -> 1 -> 'source' ->> 'available'), 'true', 'the author can open the source');
select public.delete_post(tests.get('post'));
select is((public.get_dm(tests.uid(2)) -> 'messages' -> 1 -> 'source'), '{"kind": "post", "available": false}'::jsonb,
  'a deleted source reads as unavailable and keeps the message');
select is(tests.bodies(2), 'Where from?,Can I get a lift?,Welcome back,Fourth,Third,Second,Hi Alice',
  'the messages themselves remain');

-- Files ------------------------------------------------------------------------------------------------------------------
select tests.act_as(2);
select throws_ilike($$select public.begin_dm_upload(tests.uid(3), 'image/png', 100, null, null, null, tests.req(30))$$,
  '%can''t send messages%', 'you cannot reserve a file for a stranger');
select throws_ilike($$select public.begin_dm_upload(tests.uid(1), 'image/svg+xml', 100, null, null, null, tests.req(30))$$,
  'Choose a JPEG%', 'message files follow the same type rules');
insert into tests.kv select 'dm_photo', tests.ready(2, 4);
insert into tests.kv select 'dm_video', tests.ready(2, 4, 'video/mp4');
select is(tests.path(tests.get('dm_photo')), 'direct/' || tests.get('dm_photo')::text, 'message files live in the direct folder');
select is(jsonb_array_length(public.send_dm(tests.uid(4), '', tests.req(31), null, null, array[tests.get('dm_photo'), tests.get('dm_video')]) -> 'message' -> 'attachments'),
  2, 'a message can be just files');
select throws_ilike(format($$select public.send_dm(tests.uid(4), 'again', tests.req(32), null, null, array[%L::uuid])$$, tests.get('dm_photo')),
  'Choose files that finished uploading%', 'a file can only be sent once');
select throws_ilike($$select public.send_dm(tests.uid(4), 'x', tests.req(33), null, null, array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()])$$,
  'Use up to 4 files%', 'a message holds at most four files');
select throws_ilike(format($$select public.send_dm(tests.uid(4), 'x', tests.req(34), null, null, array[%L::uuid, %L::uuid])$$, gen_random_uuid(), gen_random_uuid()),
  'Choose files that finished uploading%', 'files must belong to you and be ready');
insert into tests.kv select 'bubble_file', (public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, tests.req(35))) ->> 'mediaId';
reset role;
select public.complete_upload(tests.get('bubble_file'), 900, null);
select tests.act_as(2);
select throws_ilike(format($$select public.send_dm(tests.uid(4), 'x', tests.req(36), null, null, array[%L::uuid])$$, tests.get('bubble_file')),
  'Choose files that finished uploading%', 'a bubble file cannot be slipped into a message');
insert into tests.kv select 'dm_two', tests.ready(2, 4);
select throws_ilike(format($$select public.create_post(%L, 'update', 'x', %L, null, null, null, array[%L::uuid])$$, tests.get('bubble'), tests.req(37), tests.get('dm_two')),
  'Choose files that finished uploading%', 'a message file cannot be put in a post');
select is(tests.can_read(2, tests.path(tests.get('dm_photo'))), true, 'the sender can read a message file');
select is(tests.can_read(4, tests.path(tests.get('dm_photo'))), true, 'the recipient can read it');
select is(tests.can_read(1, tests.path(tests.get('dm_photo'))), false, 'a bubble admin cannot');
select is(tests.can_read(5, tests.path(tests.get('dm_photo'))), false, 'nor another member of the bubble');
select is(tests.can_read(3, tests.path(tests.get('dm_photo'))), false, 'nor an outsider');
select is(tests.can_read(4, tests.path(tests.get('dm_two'))), false, 'a file that was never sent is unreadable');
select is(tests.can_read(1, tests.path(tests.get('bubble_file'))), false, 'unattached bubble files are still unreadable');

-- Losing the last shared bubble ---------------------------------------------------------------------------------------
reset role;
update bubble_private.members set status = 'removed' where bubble_id = tests.get('bubble') and user_id = tests.uid(4);
select tests.act_as(4);
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'canSend', 'false', 'sending is off once the last shared bubble is gone');
select throws_ilike($$select public.send_dm(tests.uid(2), 'Bye', tests.req(40))$$, '%can''t send messages%', 'and refused');
select is(jsonb_array_length(public.get_dm(tests.uid(2)) -> 'messages'), 2, 'but the history stays readable');
select is(public.get_dm(tests.uid(2)) -> 'messages' -> 0 ->> 'body', '', 'the latest message is still there');
select is(jsonb_array_length(public.get_dm(tests.uid(2)) -> 'messages' -> 0 -> 'attachments'), 2, 'with its files');
select is(tests.can_read(4, tests.path(tests.get('dm_photo'))), true, 'and the files stay readable');
select is(public.get_home() -> 'recent' -> 0 ->> 'source', 'dm', 'the conversation stays on Home');
select is(public.list_dms() -> 'items' -> 0 ->> 'canSend', 'false', 'marked as read-only');
select is(public.mark_read(tests.tid(2), 99) ->> 'unreadTotal', '0', 'and can still be marked as read');
select throws_ilike($$select public.set_block(tests.uid(3), true)$$, 'Person not found%', 'strangers still cannot be blocked');
select tests.act_as(2);
select throws_ilike($$select public.send_dm(tests.uid(4), 'Dan?', tests.req(41))$$, '%can''t send messages%', 'the other side cannot send either');
select is(public.list_contacts() @> '[{"displayName": "Dan"}]'::jsonb, false, 'a former member is no longer a contact');

-- One thread per pair ----------------------------------------------
select tests.act_as(5);
select is(public.send_dm(tests.uid(1), 'Hi from Erin', tests.req(42), null, null, '{}') -> 'message' ->> 'seq', '1', 'Erin and Alice share two bubbles but have one thread');
select is(public.send_dm(tests.uid(1), 'Hi again', tests.req(43)) -> 'message' ->> 'seq', '2', 'which keeps counting');
reset role;
select is((select count(*)::int from bubble_private.dm_threads where user_a in (tests.uid(1), tests.uid(5)) and user_b in (tests.uid(1), tests.uid(5))), 1,
  'the pair has exactly one thread');
select throws_ok($$insert into bubble_private.dm_threads (user_a, user_b) values (tests.uid(5), tests.uid(1))$$, '23514', null,
  'the pair is stored in a fixed order');

select * from finish();
rollback;
