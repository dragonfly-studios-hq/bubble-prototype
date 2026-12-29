begin;
select no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.chat(n int) returns jsonb language sql stable as $$
  select e -> 'chat' from jsonb_array_elements(public.list_bubble_activity()) e
  where e ->> 'bubbleId' = 'b0000000-0000-4000-8000-000000000001' $$;
create function tests.b() returns uuid language sql immutable as $$ select 'b0000000-0000-4000-8000-000000000001'::uuid $$;
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
-- The nth newest message this person can read.
create function tests.msg(n int) returns jsonb language sql stable as $$ select public.get_chat(tests.b()) -> 'messages' -> (n - 1) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice hosts Supper with 2 Bob and 3 Cara. 4 Dan is in none and joins late. 5 Eve hosts another bubble.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Other', tests.uid(5));
insert into bubble_private.members (bubble_id, user_id, role) values (tests.b(), tests.uid(1), 'admin'),
  (tests.b(), tests.uid(2), 'member'), (tests.b(), tests.uid(3), 'member'), ('b0000000-0000-4000-8000-000000000002', tests.uid(5), 'admin');
-- Joining told everyone about each other; start from an empty bell.
delete from bubble_private.notifications;
insert into bubble_private.device_tokens (token, user_id, platform) values ('ExponentPushToken[bob]', tests.uid(2), 'ios'), ('ExponentPushToken[cara]', tests.uid(3), 'ios');
insert into bubble_private.mutes (user_id, bubble_id) values (tests.uid(3), tests.b());

-- Sending -----------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.send_chat(tests.b(), '  Hello all ', tests.req(1)) ->> 'body', 'Hello all', 'a message is trimmed');
select is(public.send_chat(tests.b(), 'Hello all', tests.req(1)) ->> 'seq', '1', 'a retry returns the original');
select throws_ok($$ select public.send_chat(tests.b(), 'Other', tests.req(1)) $$, 'This request id was already used with different input.');
select throws_ok($$ select public.send_chat(tests.b(), ' ', tests.req(2)) $$, 'Use 1–2000 characters for a message.');
select throws_ok($$ select public.send_chat(tests.b(), repeat('x', 2001), tests.req(2)) $$, 'Use 1–2000 characters for a message.');
select throws_ok($$ select public.send_chat(tests.b(), 'x', tests.req(2), null, array[tests.req(9)]) $$, 'Choose files that finished uploading.');
select is(jsonb_array_length(public.get_chat(tests.b()) -> 'messages'), 1, 'so one message was sent');

select tests.act_as(5);
select throws_ok($$ select public.send_chat(tests.b(), 'Hi', tests.req(3)) $$, 'Bubble not found.', 'someone outside cannot write');
select throws_ok($$ select public.get_chat(tests.b()) $$, 'Bubble not found.', 'or read');
select throws_ok($$ select public.mark_chat_read(tests.b(), 1) $$, 'Bubble not found.');

-- Unread, alerts and the bell ------------------------------------------------------------------------------------------
select tests.act_as(2);
select is((tests.chat(1) ->> 'unread')::int, 1, 'a new message is unread for others');
select is(tests.chat(1) -> 'last' ->> 'text', 'Hello all', 'with a preview');
select is(public.notification_count(), 0, 'chat stays out of the bell');
select is(jsonb_array_length(public.list_notifications() -> 'items'), 0, 'and out of its list');
reset role;
select is((select count(*)::int from bubble_private.push_jobs where user_id = tests.uid(2)), 1, 'it queues one alert');
select is((select count(*)::int from bubble_private.push_jobs where user_id = tests.uid(3)), 0, 'but none for a muted bubble');
select is((select count(*)::int from bubble_private.notifications where user_id = tests.uid(1)), 0, 'and nothing for the sender');
select is((select x -> 'data' ->> 'bubbleId' from jsonb_array_elements(public.claim_push_jobs()) x), tests.b()::text, 'the alert opens the right bubble');
update bubble_private.push_jobs set run_at = now();
select tests.act_as(2);
select is(public.mark_chat_read(tests.b(), 50), 0, 'reading clears it');
select is((tests.chat(1) ->> 'unread')::int, 0, 'and the count');
select is(public.get_chat(tests.b()) ->> 'readSeq', '1', 'the cursor stops at the newest message');
reset role;
select is(jsonb_array_length(public.claim_push_jobs()), 0, 'a message already read sends no alert');

-- Answers, reactions ----------------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.send_chat(tests.b(), 'Hi Alice', tests.req(4), (tests.msg(1) ->> 'id')::uuid) -> 'replyTo' ->> 'excerpt', 'Hello all', 'an answer quotes the original');
select is(jsonb_array_length(public.get_chat(tests.b()) -> 'messages'), 1, 'and stays out of the chat');
select is(tests.msg(1) -> 'thread' ->> 'count', '1', 'which says how many replies there are');
select is(tests.msg(1) -> 'thread' -> 'people' -> 0 ->> 'displayName', 'Bob', 'and who replied');
select is(public.get_chat(tests.b()) ->> 'newestSeq', '2', 'and how far the talk has got');
select is(jsonb_array_length(public.get_thread((tests.msg(1) ->> 'id')::uuid) -> 'messages'), 2, 'the thread has both');
select public.send_chat(tests.b(), 'And again', tests.req(41), (public.get_thread((tests.msg(1) ->> 'id')::uuid) -> 'messages' -> 1 ->> 'id')::uuid);
select is(tests.msg(1) -> 'thread' ->> 'count', '2', 'answering an answer stays in the same thread');
reset role;
select is((select string_agg(distinct user_id::text, ',') from bubble_private.notifications where kind = 'thread'), tests.uid(1)::text, 'only people in the thread hear about it');
delete from bubble_private.chat_messages where body = 'And again';
select tests.act_as(2);
select is(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'love', true) -> 0 ->> 'count', '1', 'members can react');
select is(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'love', true) -> 0 ->> 'count', '1', 'once each');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'love', false)), 0, 'and take it back');
select throws_ok($$ select public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'boo', true) $$, 'Choose a reaction.');
select is(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'lets_go', true) -> 0 ->> 'reaction', 'lets_go', 'a word can be a reaction');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'ty', true)), 2, 'and sits beside the others');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'ty', false)), 1, 'a word can be taken back');
select throws_ok($$ select public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'lets go', true) $$, 'Choose a reaction.', 'only the listed words');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'lets_go', false)), 0, 'clean up');
select is(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, '🔥', true) -> 0 ->> 'reaction', '🔥', 'any emoji can be a reaction');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, '👨‍👩‍👧', true)), 2, 'a joined emoji counts as one');
select throws_ok($$ select public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, 'ok 🔥', true) $$, 'Choose a reaction.', 'an emoji with words is not one');
select throws_ok($$ select public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, '1', true) $$, 'Choose a reaction.', 'nor is a digit');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, '🔥', false)), 1, 'an emoji can be taken back');
select is(jsonb_array_length(public.set_chat_reaction((tests.msg(1) ->> 'id')::uuid, '👨‍👩‍👧', false)), 0, 'clean up again');

-- Joining late, blocking ---------------------------------------------------------------------------------------------------
reset role;
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values (tests.b(), tests.uid(4), 'member', clock_timestamp());
select tests.act_as(4);
select is(jsonb_array_length(public.get_chat(tests.b()) -> 'messages'), 0, 'someone new sees nothing from before they joined');
select is(tests.chat(1) -> 'last', 'null'::jsonb, 'not even a preview');
select tests.act_as(2);
select public.send_chat(tests.b(), 'Welcome Dan', tests.req(5), (tests.msg(1) ->> 'id')::uuid);
select tests.act_as(4);
select is(tests.msg(1) ->> 'body', 'Welcome Dan', 'but everything after');
select is(tests.msg(1) -> 'replyTo' ->> 'excerpt', null, 'a quote from before they joined is hidden');
select ok(tests.msg(1) -> 'replyTo' <> 'null'::jsonb, 'though it still shows as an answer');
select public.set_block(tests.uid(2), true);
select is(jsonb_array_length(public.get_chat(tests.b()) -> 'messages'), 0, 'a blocked person’s messages disappear');
select is((tests.chat(1) ->> 'unread')::int, 0, 'and are not counted');
select public.send_chat(tests.b(), 'Thanks', tests.req(6));
select tests.act_as(2);
select isnt(tests.msg(1) ->> 'body', 'Thanks', 'in both directions');

-- Deleting and reporting ---------------------------------------------------------------------------------------------------
select tests.act_as(3);
select throws_ok($$ select public.delete_chat_message((tests.msg(1) ->> 'id')::uuid) $$, 'Only the author or a bubble admin can delete a message.');
select is(public.report_chat_message((tests.msg(1) ->> 'id')::uuid, 'other') ->> 'status', 'received', 'a member can report a message');
select is(public.report_chat_message((tests.msg(1) ->> 'id')::uuid, 'spam') ->> 'status', 'received', 'twice changes nothing');
select throws_ok($$ select public.list_reports(tests.b()) $$, 'Only a bubble admin can see reports.');
select tests.act_as(4);
select throws_ok($$ select public.report_chat_message((tests.msg(1) ->> 'id')::uuid, 'other') $$, 'You can’t report your own message.');
select tests.act_as(1);
select is(jsonb_array_length(public.list_reports(tests.b())), 1, 'hosts see one report');
select is(public.list_reports(tests.b()) -> 0 ->> 'excerpt', 'Thanks', 'with what was said');
select public.resolve_report((public.list_reports(tests.b()) -> 0 ->> 'id')::uuid, 'remove');
select isnt(tests.msg(1) ->> 'body', 'Thanks', 'removing it deletes the message');
select lives_ok($$ select public.delete_chat_message((tests.msg(1) ->> 'id')::uuid) $$, 'a host can delete any message');

-- Looks and cover photos ----------------------------------------------------------------------------------------------------
reset role;
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state) values
  ('c0000000-0000-4000-8000-000000000001', tests.b(), tests.uid(1), 'image/jpeg', 100, 'ready'),
  ('c0000000-0000-4000-8000-000000000002', tests.b(), tests.uid(1), 'image/jpeg', 100, 'ready'),
  ('c0000000-0000-4000-8000-000000000003', tests.b(), tests.uid(2), 'image/jpeg', 100, 'ready');
select tests.act_as(2);
select throws_ok($$ select public.set_bubble_look(tests.b(), 'moss', 'clean', true, null) $$, 'Only a bubble admin can change how it looks.');
select is(public.send_chat(tests.b(), '', tests.req(7), null, array['c0000000-0000-4000-8000-000000000003'::uuid]) -> 'attachments' -> 0 ->> 'contentType', 'image/jpeg', 'a photo can be sent without words');
select ok(bubble_media.can_read(tests.msg(1) -> 'attachments' -> 0 ->> 'path'), 'members can open it');
select is((tests.chat(1) -> 'last' ->> 'attachmentCount')::int, 1, 'and the preview says there is a file');
select tests.act_as(5);
select ok(not bubble_media.can_read('b0000000-0000-4000-8000-000000000001/c0000000-0000-4000-8000-000000000003'), 'people outside cannot');
select throws_ok($$ select public.set_bubble_look(tests.b(), 'moss', 'clean', true, null) $$, 'Bubble not found.');
select tests.act_as(1);
select throws_ok($$ select public.set_bubble_look(tests.b(), 'beige', 'clean', true, null) $$, 'Choose a theme.');
select throws_ok($$ select public.set_bubble_look(tests.b(), 'moss', 'clean', true, null, null, 'lava') $$, 'Choose a backdrop.');
select is(public.set_bubble_look(tests.b(), 'moss', 'clean', true, null, null, 'foam') ->> 'backdrop', 'foam', 'a host can pick a backdrop');
select throws_ok($$ select public.set_bubble_look(tests.b(), 'moss', 'clean', true, 'photo') $$, 'Choose a photo for the cover.');
select throws_ok($$ select public.set_bubble_look(tests.b(), 'moss', 'clean', true, 'photo', 'c0000000-0000-4000-8000-000000000003') $$, 'Choose a photo that finished uploading.', 'someone else’s file is refused');
select is(public.set_bubble_look(tests.b(), 'moss', 'classic', true, 'photo', 'c0000000-0000-4000-8000-000000000001') -> 'photo' ->> 'id', 'c0000000-0000-4000-8000-000000000001', 'a photo can be the cover');
select is(public.set_bubble_look(tests.b(), 'butter', 'clean', false, 'photo') -> 'photo' ->> 'id', 'c0000000-0000-4000-8000-000000000001', 'and stays while other things change');
select is(public.set_bubble_look(tests.b(), 'butter', 'clean', false, 'photo', 'c0000000-0000-4000-8000-000000000002') -> 'photo' ->> 'id', 'c0000000-0000-4000-8000-000000000002', 'or is replaced');
select is(public.set_bubble_look(tests.b(), 'butter', 'clean', false, null) ->> 'cover', null, 'or dropped');
select is(public.get_account() -> 'bubbles' -> 0 -> 'look' ->> 'theme', 'butter', 'everyone gets the look with the bubble');
reset role;
select is((select count(*)::int from bubble_private.media_objects where released_at is not null), 2, 'replaced covers are released for cleanup');

-- Leaving, and nothing reachable directly --------------------------------------------------------------------------------------
select tests.act_as(3);
select public.leave_bubble(tests.b(), null);
select throws_ok($$ select public.get_chat(tests.b()) $$, 'Bubble not found.', 'leaving ends access');
select throws_ok($$ select * from bubble_private.chat_messages $$, '42501', null, 'the tables are not readable directly');
select tests.act_as(4);
set local role anon;
select throws_ok($$ select public.get_chat(tests.b()) $$, '42501', null, 'and signed-out people have no access');

reset role;
select * from finish();
rollback;
