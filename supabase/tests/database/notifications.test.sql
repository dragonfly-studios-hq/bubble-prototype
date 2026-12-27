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
-- Notification rows of a person, newest first, as the app would list them.
create function tests.kinds(n int) returns text language plpgsql as $$
declare r text;
begin
  perform tests.act_as(n);
  select coalesce(string_agg(i ->> 'kind', ',' order by o), '') into r
    from jsonb_array_elements(public.list_notifications() -> 'items') with ordinality t(i, o);
  reset role;
  return r;
end $$;
create function tests.count_for(n int) returns int language plpgsql as $$
declare r int;
begin
  perform tests.act_as(n);
  r := public.notification_count();
  reset role;
  return r;
end $$;
create function tests.signals(n int, scope text) returns int language sql security definer as
  $$ select count(*)::int from realtime.messages where topic = 'user:' || tests.uid(n) and payload ->> 'scope' = scope $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob, 3 Cara (has an account, not in the bubble yet), 4 Dan (never joins)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member');
-- Joining is covered in its own section below; start the rest from a clean bell.
delete from bubble_private.notifications;

-- Replies ------------------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'post', (public.create_post(tests.get('bubble'), 'update', 'Bob''s secret plan', tests.req(1)))->>'id';
select tests.act_as(1);
insert into tests.kv select 'reply', (public.add_reply(tests.get('post'), null, 'Alice replies', tests.req(2)))->>'id';
select is(tests.kinds(2), 'reply', 'the post author is notified of a reply');
select is(tests.kinds(1), '', 'the replier is not notified about their own reply');
select is(tests.count_for(2), 1, 'and it counts as unread');
select tests.act_as(2);
select ok(not (public.list_notifications() -> 'items' -> 0)::text ilike '%secret plan%' and not (public.list_notifications() -> 'items' -> 0)::text ilike '%Alice replies%',
  'a notification never carries post or reply text');
select is(public.list_notifications() -> 'items' -> 0 -> 'actor' ->> 'displayName', 'Alice', 'it names who replied');
select is(public.list_notifications() -> 'items' -> 0 -> 'bubble' ->> 'name', 'Brunch', 'and where');
select is(public.list_notifications() -> 'items' -> 0 ->> 'postId', tests.get('post')::text, 'and points at the post');
select public.add_reply(tests.get('post'), null, 'talking to myself', tests.req(3));
select is(tests.kinds(2), 'reply', 'replying to your own post notifies nobody new');
select public.add_reply(tests.get('post'), tests.get('reply'), 'Bob answers Alice', tests.req(4));
select is(tests.kinds(1), 'reply', 'the author of the reply being answered is notified');
select is(tests.kinds(2), 'reply', 'and the post author is not told twice about their own reply');
select tests.act_as(2);
select is(public.mark_notifications_read(array[(public.list_notifications() -> 'items' -> 0 ->> 'id')::uuid]), 0, 'marking read returns the new unread count');
reset role;

-- Reading and visibility -----------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.list_notifications() ->> 'unread', '1', 'list_notifications reports the unread count');
select is(public.mark_notifications_read(), 0, 'marking everything read clears the count');
select is(public.list_notifications() -> 'items' -> 0 ->> 'readAt' is not null, true, 'read items stay in the list');
select is(public.list_notifications(null, null, 1) ->> 'nextCursor', null, 'a single item has no next page');
reset role;
select tests.act_as(2);
select throws_ilike($$select public.list_notifications(now(), null)$$, '%cursor%', 'half a cursor is rejected');
reset role;

-- Messages are one entry per conversation ------------------------------------------------------------------------
select tests.act_as(1);
select public.send_dm(tests.uid(2), 'first', tests.req(10));
select public.send_dm(tests.uid(2), 'second', tests.req(11));
reset role;
select is(tests.kinds(2), 'reply', 'messages are not listed in the bell');
select is((select count(*)::int from bubble_private.notifications where kind = 'message'), 1, 'stored once');
select is(tests.count_for(2), 0, 'nor counted in it');
select tests.act_as(2);
select public.mark_read((public.get_dm(tests.uid(1)) -> 'thread' ->> 'id')::uuid, 2);
select is(public.notification_count(), 0, 'reading the conversation leaves the bell at zero');
reset role;

-- Invitations ----------------------------------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'invite', (public.create_invite(tests.get('bubble'), 'cara@example.test'))->>'invitationId';
select public.create_invite(tests.get('bubble'), 'nobody@example.test');
reset role;
select is(tests.kinds(3), 'invitation', 'an existing account is notified of an invitation');
select is((select count(*)::int from bubble_private.notifications where kind = 'invitation'), 1, 'an address with no account gets nothing stored');
select tests.act_as(3);
select is(public.list_notifications() -> 'items' -> 0 -> 'actor' ->> 'displayName', 'Alice', 'it says who invited');
select public.decline_invite(tests.get('invite'));
select is(tests.kinds(3), '', 'a declined invitation disappears');
reset role;
select tests.act_as(1);
insert into tests.kv select 'invite2', (public.create_invite(tests.get('bubble'), 'cara@example.test'))->>'invitationId';
reset role;
select is(tests.kinds(3), 'invitation', 'a new invitation notifies again');
select tests.act_as(1);
select public.revoke_invite(tests.get('invite2'));
reset role;
select is(tests.kinds(3), '', 'a revoked invitation disappears');
select tests.act_as(1);
insert into tests.kv select 'invite3', (public.create_invite(tests.get('bubble'), 'cara@example.test'))->>'invitationId';
reset role;
update bubble_private.invitations set expires_at = now() - interval '1 minute' where id = tests.get('invite3');
select is(tests.kinds(3), '', 'an expired invitation disappears');
update bubble_private.invitations set expires_at = now() + interval '1 day' where id = tests.get('invite3');
select tests.act_as(3);
select public.accept_invite(null, tests.get('invite3'));
reset role;
select is(tests.kinds(3), '', 'an accepted invitation disappears');
delete from bubble_private.notifications where kind = 'member_joined';

-- Reminders ----------------------------------------------------------------------------------------------
insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, link, time_zone, local_time, local_date,
    starts_at, duration_minutes, status, created_at, reminder_minutes)
  values ('e0000000-0000-4000-8000-000000000001', tests.get('bubble'), tests.uid(1), 'Brunch', 'online', 'https://example.test/m',
    'UTC', '10:00', current_date + 1, now() + interval '23 hours', 60, 'confirmed', now() - interval '3 days', 1440),
  ('e0000000-0000-4000-8000-000000000002', tests.get('bubble'), tests.uid(1), 'Spur of the moment', 'online', 'https://example.test/m',
    'UTC', '10:00', current_date + 1, now() + interval '23 hours', 60, 'confirmed', now(), 1440),
  ('e0000000-0000-4000-8000-000000000003', tests.get('bubble'), tests.uid(1), 'Next month', 'online', 'https://example.test/m',
    'UTC', '10:00', current_date + 30, now() + interval '30 days', 60, 'confirmed', now() - interval '3 days', 1440);
delete from bubble_private.notifications where kind = 'event_created';
select tests.act_as(3);
select public.set_rsvp('e0000000-0000-4000-8000-000000000001', 'no');
reset role;
select bubble_private.enqueue_event_reminders();
select is((select count(*)::int from bubble_private.notifications where kind = 'reminder'), 2,
  'the day-before reminder goes to the members who have not answered No');
select bubble_private.enqueue_event_reminders();
select is((select count(*)::int from bubble_private.notifications where kind = 'reminder'), 2, 'running the job again sends nothing twice');
select is((select count(*)::int from bubble_private.notifications where event_id = 'e0000000-0000-4000-8000-000000000002'), 0,
  'an event planned inside its reminder window gets no reminder');
select is((select count(*)::int from bubble_private.notifications where event_id = 'e0000000-0000-4000-8000-000000000003'), 0,
  'and one that is a month away gets none yet');
select is(tests.kinds(2), 'reminder,reply', 'members see the reminder');
select is(tests.kinds(3), '', 'someone who answered No does not');
select tests.act_as(2);
select public.set_rsvp('e0000000-0000-4000-8000-000000000001', 'no');
reset role;
select is(tests.kinds(2), 'reply', 'answering No withdraws a reminder');
select tests.act_as(2);
select public.set_rsvp('e0000000-0000-4000-8000-000000000001', 'yes');
reset role;
select is(tests.kinds(2), 'reminder,reply', 'and changing your mind brings it back');
update bubble_private.event_occurrences set starts_at = now() - interval '1 minute' where id = 'e0000000-0000-4000-8000-000000000001';
select is(tests.kinds(1), 'reply', 'a reminder disappears once the event has started');
update bubble_private.event_occurrences set starts_at = now() + interval '23 hours' where id = 'e0000000-0000-4000-8000-000000000001';
update bubble_private.event_occurrences set status = 'cancelled', cancelled_at = now() where id = 'e0000000-0000-4000-8000-000000000001';
select is(tests.kinds(1), 'reply', 'and when the event is cancelled');
select is(bubble_private.enqueue_event_reminders(), 0, 'a cancelled event generates no more reminders');
update bubble_private.event_occurrences set status = 'confirmed', cancelled_at = null where id = 'e0000000-0000-4000-8000-000000000001';

-- Push -----------------------------------------------------------------------------------------------------
select tests.act_as(2);
select public.register_device('ExponentPushToken[bob-phone]', 'ios');
select public.register_device('ExponentPushToken[bob-phone]', 'ios');
select throws_ilike($$select public.register_device('short', 'ios')$$, '%not valid%', 'a malformed token is rejected');
select throws_ilike($$select public.register_device('ExponentPushToken[bob-phone]', 'android')$$, '%not supported%', 'only iOS is supported');
reset role;
select is((select count(*)::int from bubble_private.device_tokens), 1, 'registering the same device twice keeps one token');
select tests.act_as(1);
insert into tests.kv select 'p2', (public.create_post(tests.get('bubble'), 'update', 'Alice''s post', tests.req(20)))->>'id';
select tests.act_as(2);
select public.add_reply(tests.get('p2'), null, 'Private words from Bob', tests.req(21));
select public.send_dm(tests.uid(1), 'Hello there', tests.req(22));
select tests.act_as(1);
select public.send_dm(tests.uid(2), 'Reply with a name in it', tests.req(23));
reset role;
select is((select count(*)::int from bubble_private.push_jobs), 1, 'only people with a registered device get push jobs');
select is((select user_id from bubble_private.push_jobs), tests.uid(2), 'for the notified person');
select is((select count(*)::int from public.claim_push_jobs(10) j), 1, 'one job is due');
select is(public.claim_push_jobs(10), '[]'::jsonb, 'and a claimed job is leased, not handed out twice');
update bubble_private.push_jobs set run_at = now() - interval '1 second';
select ok(public.claim_push_jobs(10) -> 0 ->> 'body' = 'You have a new message.', 'push text is generic');
update bubble_private.push_jobs set run_at = now() - interval '1 second';
select ok(not public.claim_push_jobs(10)::text ~ '(Alice|Bob|Reply with a name|Private words)', 'and never carries names or message text');

-- Outcomes: retry with backoff, then give up; bad tokens are dropped.
select is((select attempts::int from bubble_private.push_jobs), 3, 'each claim counts as an attempt');
select public.finish_push_job((select id from bubble_private.push_jobs), 'retry', 'timeout');
select is((select status from bubble_private.push_jobs), 'pending', 'a transient failure keeps the job');
select ok((select run_at > now() + interval '7 minutes' from bubble_private.push_jobs), 'and backs off by 2^attempts minutes');
update bubble_private.push_jobs set attempts = 5;
select public.finish_push_job((select id from bubble_private.push_jobs), 'retry', 'timeout');
select is((select status from bubble_private.push_jobs), 'dead', 'after five attempts the job is abandoned');
update bubble_private.push_jobs set status = 'pending', run_at = now() - interval '1 second', attempts = 0;
select public.finish_push_job((select id from bubble_private.push_jobs), 'sent', null, array['ExponentPushToken[bob-phone]']);
select is((select status from bubble_private.push_jobs), 'sent', 'a delivered job is marked sent');
select is((select count(*)::int from bubble_private.device_tokens), 0, 'and a token the push service rejected is removed');
select throws_ilike($$select public.finish_push_job(gen_random_uuid(), 'bogus')$$, '%Unknown outcome%', 'unknown outcomes are rejected');

-- A job is dropped, not sent, when the notification is no longer relevant.
select tests.act_as(2);
select public.register_device('ExponentPushToken[bob-phone-2]', 'ios');
select tests.act_as(1);
select public.send_dm(tests.uid(2), 'Another one', tests.req(24));
reset role;
select is((select count(*)::int from bubble_private.push_jobs where status = 'pending'), 1, 'a new message queues a push');
select tests.act_as(2);
select public.mark_read((public.get_dm(tests.uid(1)) -> 'thread' ->> 'id')::uuid, 99);
reset role;
select is(public.claim_push_jobs(10), '[]'::jsonb, 'a message read before delivery is not pushed');
select is((select last_error from bubble_private.push_jobs where status = 'dead' order by created_at desc limit 1), 'cancelled', 'it is marked cancelled');

select tests.act_as(1);
select public.add_reply(tests.get('post'), null, 'one more', tests.req(25));
reset role;
select is((select count(*)::int from bubble_private.push_jobs where status = 'pending'), 1, 'a reply queues a push');
select tests.act_as(2);
select public.mark_notifications_read();
reset role;
select is(public.claim_push_jobs(10), '[]'::jsonb, 'a notification read before delivery is not pushed');

-- Revocation ---------------------------------------------------------------------------------------------
select tests.act_as(1);
select public.add_reply(tests.get('post'), null, 'pending alert', tests.req(27));
reset role;
select is((select count(*)::int from bubble_private.push_jobs where status = 'pending'), 1, 'a reply queues a push for the post author');
select tests.act_as(1);
select public.remove_member(tests.get('bubble'), tests.uid(2));
reset role;
select is(tests.kinds(2), '', 'a removed member sees nothing about the bubble');
select is(public.claim_push_jobs(10), '[]'::jsonb, 'and no pending alert about the bubble is delivered');
select is(tests.count_for(2), 0, 'with nothing unread');

-- Live signals ---------------------------------------------------------------------------------------------
select is(tests.signals(1, 'feed') > 0, true, 'posting and replying signal other members');
select is((select count(*)::int from realtime.messages where payload::text ilike '%Alice''s post%' or payload::text ilike '%pending alert%'), 0,
  'signals never contain content');
select is((select payload ->> 'bubbleId' from realtime.messages where topic = 'user:' || tests.uid(1) and payload ->> 'scope' = 'feed' limit 1),
  tests.get('bubble')::text, 'a bubble signal says which bubble');
select is((select payload ->> 'threadId' from realtime.messages where topic = 'user:' || tests.uid(1) and payload ->> 'scope' = 'dm' limit 1) is not null,
  true, 'a message signal says which conversation');
select is(tests.signals(2, 'members') > 0, true, 'the removed person is told their access changed');
create temp table before_signals as select count(*) n from realtime.messages where topic = 'user:' || tests.uid(2);
select tests.act_as(1);
select public.create_post(tests.get('bubble'), 'update', 'After removal', tests.req(28));
reset role;
select is((select count(*) from realtime.messages where topic = 'user:' || tests.uid(2)), (select n from before_signals),
  'a removed member receives no more signals about the bubble');

-- Access ---------------------------------------------------------------------------------------------------
select tests.act_as(1);
select set_config('realtime.topic', 'user:' || tests.uid(1), true);
select is((select count(*) > 0 from realtime.messages), true, 'you can listen to your own channel');
select set_config('realtime.topic', 'user:' || tests.uid(2), true);
select is((select count(*)::int from realtime.messages), 0, 'but not to anyone else''s');
select throws_ok($$insert into realtime.messages (topic, extension, payload, event, private) values ('user:' || tests.uid(1), 'broadcast', '{}', 'refresh', true)$$,
  null, null, 'and cannot publish on it');
select throws_ilike($$select * from bubble_private.notifications$$, 'permission denied%', 'notification rows are not readable directly');
select throws_ilike($$select * from bubble_private.device_tokens$$, 'permission denied%', 'nor are device tokens');
select throws_ilike($$select public.claim_push_jobs(1)$$, 'permission denied%', 'members cannot run the push worker');
reset role;
-- Reactions, newcomers and new gatherings ----------------------------------------------------------------
insert into bubble_private.bubbles (id, name, created_by) values ('b0000000-0000-4000-8000-000000000002', 'Hikers', tests.uid(1));
insert into tests.kv values ('hikers', 'b0000000-0000-4000-8000-000000000002');
delete from bubble_private.notifications;
delete from bubble_private.push_jobs;
insert into bubble_private.device_tokens (token, user_id, platform) values ('ExponentPushToken[alice-phone]', tests.uid(1), 'ios');
insert into bubble_private.members (bubble_id, user_id, role) values (tests.get('hikers'), tests.uid(1), 'admin');
insert into bubble_private.members (bubble_id, user_id) values (tests.get('hikers'), tests.uid(2));
select is(tests.kinds(1), 'member_joined', 'an existing member hears that someone joined');
select is(tests.kinds(2), '', 'the person who joined is not told');
delete from bubble_private.notifications;

select tests.act_as(1);
insert into tests.kv select 'hpost', (public.create_post(tests.get('hikers'), 'update', 'Trail report', tests.req(40)))->>'id';
select tests.act_as(2);
select public.set_reaction(tests.get('hpost'), null, 'like', true);
select public.set_reaction(tests.get('hpost'), null, 'love', true);
reset role;
select is(tests.kinds(1), 'reaction', 'the author hears about a reaction, once per person');
select is(tests.kinds(2), '', 'and the reactor does not');
select is(public.claim_push_jobs(10)::text ~ 'Someone reacted to you.', true, 'its push text is generic');
select tests.act_as(2);
select public.set_reaction(tests.get('hpost'), null, 'like', false);
select public.set_reaction(tests.get('hpost'), null, 'love', false);
reset role;
select is(tests.kinds(1), '', 'taking the reactions back withdraws it');
select tests.act_as(1);
select public.set_reaction(tests.get('hpost'), null, 'like', true);
reset role;
select is(tests.kinds(1), '', 'reacting to your own post notifies nobody');
select tests.act_as(2);
insert into tests.kv select 'hreply', (public.add_reply(tests.get('hpost'), null, 'Nice', tests.req(41)))->>'id';
select tests.act_as(1);
select public.set_reaction(null, tests.get('hreply'), 'like', true);
reset role;
select is(tests.kinds(2), 'reaction', 'a reaction to a reply notifies the reply''s author');
select is(tests.kinds(1), 'reply', 'and no one else');

insert into bubble_private.members (bubble_id, user_id) values (tests.get('hikers'), tests.uid(3));
select is(tests.kinds(1), 'member_joined,reply', 'every existing member hears about a newcomer');
select is(tests.kinds(3), '', 'but the newcomer does not');
select is(tests.kinds(2), 'member_joined,reaction', 'including the other members');
select is(public.claim_push_jobs(20)::text ~ 'Someone new joined your bubble.', true, 'its push text is generic');
update bubble_private.members set status = 'left', left_at = now() where bubble_id = tests.get('hikers') and user_id = tests.uid(3);
select is(tests.kinds(2), 'reaction', 'it disappears once they leave');
delete from bubble_private.notifications where kind = 'member_joined';
update bubble_private.members set status = 'active', left_at = null where bubble_id = tests.get('hikers') and user_id = tests.uid(3);
select is(tests.kinds(2), 'member_joined,reaction', 'and coming back is news again');

delete from bubble_private.notifications;
select tests.act_as(2);
insert into tests.kv select 'hevent', (public.create_event(tests.get('hikers'), 'Summit', 'in_person', 'UTC', '08:00',
  array[current_date + 5], tests.req(42), '', 'Trailhead', null, 120))->>'id';
reset role;
select is(tests.kinds(1), 'event_created', 'the bubble hears about a new gathering');
select is(tests.kinds(3), 'event_created', 'every other member does');
select is(tests.kinds(2), '', 'the organizer does not');
select is(public.claim_push_jobs(20)::text ~ 'A new plan was made.', true, 'its push text is generic');
select tests.act_as(2);
select public.cancel_event(tests.get('hevent'), (public.get_event(tests.get('hevent'))->>'version')::int);
reset role;
select is(tests.kinds(1), '', 'a cancelled gathering disappears');

delete from bubble_private.notifications;
select tests.act_as(2);
select public.create_event(tests.get('hikers'), 'Weekly walk', 'in_person', 'UTC', '07:00',
  array[current_date + 3], tests.req(43), '', 'Park', null, 60, 'weekly', 4);
reset role;
select is((select count(*)::int from bubble_private.notifications where kind = 'event_created' and user_id = tests.uid(1)), 1,
  'a repeating gathering is announced once');

delete from bubble_private.notifications;
insert into bubble_private.members (bubble_id, user_id) values (tests.get('hikers'), tests.uid(4));
select tests.act_as(1);
select public.set_block(tests.uid(4), true);
reset role;
delete from bubble_private.notifications;
select tests.act_as(4);
select public.set_reaction(tests.get('hpost'), null, 'wow', true);
reset role;
select is(tests.kinds(1), '', 'someone you blocked cannot reach you through a reaction');
select tests.act_as(4);
select public.create_event(tests.get('hikers'), 'Blocked plan', 'in_person', 'UTC', '07:00',
  array[current_date + 4], tests.req(44), '', 'Park', null, 60);
reset role;
select is(tests.kinds(1), '', 'or through a gathering');

select tests.act_as(4);
select is(public.notification_count(), 0, 'a person with nothing has a zero count');
reset role;

select * from finish();
rollback;
