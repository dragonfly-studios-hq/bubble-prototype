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
-- kind:title-or-post-kind-or-message:author, newest first
create function tests.lines(j jsonb) returns text language sql immutable as
  $$ select coalesce(string_agg(x ->> 'kind' || ':' || coalesce(x -> 'event' ->> 'title', x -> 'copies' -> 0 -> 'post' -> 'activity' ->> 'title',
       x -> 'copies' -> 0 -> 'post' ->> 'kind', x -> 'message' ->> 'body') || ':' || (x -> 'author' ->> 'displayName'), ',' order by o), '')
     from jsonb_array_elements(j -> 'items') with ordinality t(x, o) $$;
create function tests.msg(b text) returns uuid language sql security definer set search_path = '' as
  $$ select id from bubble_private.messages where body = b $$;
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('40000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice hosts Brunch and Hiking. 2 Bob is in both. 3 Cara joined Brunch an hour ago. 4 Dan is in neither.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Hiking', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(3), 'member', now() - interval '1 hour'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(2), 'member', now() - interval '10 days');

insert into bubble_private.posts (id, bubble_id, author_id, kind, body, created_at) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', 'Old news', now() - interval '5 days'),
  ('a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', 'Hello', now() - interval '50 minutes'),
  ('a0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', tests.uid(1), 'major_update', 'Big', now() - interval '40 minutes'),
  ('a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', tests.uid(2), 'activity', '', now() - interval '30 minutes'),
  ('a0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000001', tests.uid(3), 'update', 'Mine', now() - interval '20 minutes');
insert into bubble_private.activities (post_id, activity_type, title) values ('a0000000-0000-4000-8000-000000000004', 'ate', 'Pho Bar');

-- Bob's weekly Yoga (3 gatherings), Alice's Trail, and one she cancelled.
insert into bubble_private.event_series (id, bubble_id, organizer_id, frequency, occurrence_count, time_zone, local_time, anchor_date, created_at)
  values ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', tests.uid(2), 'weekly', 3, 'UTC', '12:00', current_date + 7, now() - interval '15 minutes');
insert into bubble_private.event_occurrences (bubble_id, series_id, number, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, status, created_at)
select 'b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', n, tests.uid(2), 'Yoga', 'in_person', 'Park', 'UTC', '12:00',
  current_date + 7 * n, (current_date + 7 * n)::timestamptz + interval '12 hours', 'confirmed', now() - interval '15 minutes' from generate_series(1, 3) n;
insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, status, created_at) values
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'Trail', 'in_person', 'Hill', 'UTC', '09:00', current_date + 2, (current_date + 2)::timestamptz + interval '9 hours', 'confirmed', now() - interval '10 minutes'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'Cancelled thing', 'in_person', 'Hill', 'UTC', '09:00', current_date + 3, (current_date + 3)::timestamptz + interval '9 hours', 'cancelled', now() - interval '5 minutes');

-- What others did, and what you did, newest first --------------------------------------------------------------
select tests.act_as(2);
select is(tests.lines(public.list_catch_up()),
  'event:Trail:Alice,event:Yoga:Bob,post:update:Cara,post:Pho Bar:Bob,post:major_update:Alice,post:update:Alice,post:update:Alice',
  'Bob sees posts and plans from every bubble he is in, his own included, newest first');
select is(public.list_catch_up() -> 'items' -> 0 ->> 'kind', 'event', 'each card says whether it is a post, an event or a message');
select is(public.list_catch_up() -> 'items' -> 0 -> 'bubble' ->> 'name', 'Hiking', 'an event names its bubble');
select is(public.list_catch_up() -> 'items' -> 1 ->> 'mine', 'true', 'and says when it is yours');
select is(public.list_catch_up() -> 'items' -> 2 -> 'copies' -> 0 -> 'bubble' ->> 'name', 'Brunch', 'a post names the bubble it is in');
select is(public.list_catch_up() -> 'items' -> 2 -> 'copies' -> 0 -> 'post' ->> 'body', 'Mine', 'and carries its text');
select is(jsonb_typeof(public.list_catch_up() -> 'items' -> 2 -> 'copies' -> 0 -> 'post' -> 'reactions'), 'array', 'with its reactions');

select tests.act_as(3);
select is(tests.lines(public.list_catch_up()), 'event:Yoga:Bob,post:update:Cara,post:Pho Bar:Bob,post:update:Alice',
  'Cara sees only what happened after she joined, and a repeating event once');
select is(public.list_catch_up() -> 'items' -> 2 -> 'copies' -> 0 -> 'post' -> 'activity' ->> 'type', 'ate', 'an activity carries its type and title');

select tests.act_as(1);
select is(tests.lines(public.list_catch_up()),
  'event:Trail:Alice,event:Yoga:Bob,post:update:Cara,post:Pho Bar:Bob,post:major_update:Alice,post:update:Alice,post:update:Alice',
  'a host sees the same as anyone else');

select tests.act_as(4);
select is(public.list_catch_up() -> 'items', '[]'::jsonb, 'someone in no bubble sees nothing');

-- Paging -----------------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(tests.lines(public.list_catch_up(null, null, 2)), 'event:Trail:Alice,event:Yoga:Bob', 'a page stops at the limit');
select is(tests.lines(public.list_catch_up((public.list_catch_up(null, null, 2) -> 'nextCursor' ->> 'at')::timestamptz,
    (public.list_catch_up(null, null, 2) -> 'nextCursor' ->> 'id')::uuid, 2)), 'post:update:Cara,post:Pho Bar:Bob',
  'the cursor continues where it stopped');
select is(public.list_catch_up((public.list_catch_up(null, null, 4) -> 'nextCursor' ->> 'at')::timestamptz,
    (public.list_catch_up(null, null, 4) -> 'nextCursor' ->> 'id')::uuid, 4) -> 'nextCursor', 'null'::jsonb, 'the last page has no cursor');
select throws_ilike($$select public.list_catch_up(now(), null)$$, '%complete cursor%', 'half a cursor is refused');

-- A post shared into several bubbles is one card -------------------------------------------------------------
reset role;
insert into bubble_private.posts (id, bubble_id, author_id, kind, body, crosspost_id, created_at) values
  ('a0000000-0000-4000-8000-000000000011', 'b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', 'Everywhere',
   'd0000000-0000-4000-8000-000000000001', now() - interval '2 minutes'),
  ('a0000000-0000-4000-8000-000000000012', 'b0000000-0000-4000-8000-000000000002', tests.uid(1), 'update', 'Everywhere',
   'd0000000-0000-4000-8000-000000000001', now() - interval '1 minute');
select tests.act_as(2);
select is(public.list_catch_up() -> 'items' -> 0 ->> 'kind', 'post', 'a shared post is one card, newest at the top');
select is(jsonb_array_length(public.list_catch_up() -> 'items' -> 0 -> 'copies'), 2, 'with a copy for each bubble Bob is in');
select is(public.list_catch_up() -> 'items' -> 0 -> 'copies' -> 0 -> 'bubble' ->> 'name', 'Hiking', 'led by the newest copy');
select is(public.list_catch_up() -> 'items' -> 0 -> 'copies' -> 1 -> 'bubble' ->> 'name', 'Brunch', 'then the other');
select is((select count(*)::int from jsonb_array_elements(public.list_catch_up() -> 'items') x where x -> 'copies' -> 0 -> 'post' ->> 'body' = 'Everywhere'), 1,
  'and it appears once');
select is(public.set_reaction((public.list_catch_up() -> 'items' -> 0 -> 'copies' -> 1 -> 'post' ->> 'id')::uuid, null, 'love', true)::text,
  '[{"mine": true, "count": 1, "reaction": "love"}]', 'a reaction goes to the copy it was made on');
select is(public.list_catch_up() -> 'items' -> 0 -> 'copies' -> 1 -> 'post' -> 'reactions' -> 0 ->> 'count', '1', 'which shows only on that copy');
select is(jsonb_array_length(public.list_catch_up() -> 'items' -> 0 -> 'copies' -> 0 -> 'post' -> 'reactions'), 0, 'not on the other');
select tests.act_as(3);
select is(jsonb_array_length(public.list_catch_up() -> 'items' -> 0 -> 'copies'), 1, 'Cara, who is only in Brunch, sees just that copy');
select is(public.list_catch_up() -> 'items' -> 0 -> 'copies' -> 0 -> 'bubble' ->> 'name', 'Brunch', 'of the shared post');
select tests.act_as(1);
select is(public.list_catch_up() -> 'items' -> 0 ->> 'mine', 'true', 'the author sees their own shared post once, as theirs');
reset role;
delete from bubble_private.posts where crosspost_id is not null;

-- Private messages --------------------------------------------------------------------------------------------
select tests.act_as(1);
select public.send_dm(tests.uid(2), 'first hello', tests.req(1));
select public.send_dm(tests.uid(2), 'second hello', tests.req(2));
select tests.act_as(2);
select is(tests.lines(public.list_catch_up(null, null, 1)), 'dm:second hello:Alice',
  'a conversation is one card, the latest message the other person sent');
select is(public.list_catch_up(null, null, 1) -> 'items' -> 0 -> 'message' ->> 'senderId', tests.uid(1)::text, 'it says who sent it');
select tests.act_as(1);
select is(tests.lines(public.list_catch_up(null, null, 1)), 'event:Trail:Alice', 'the sender does not see their own message');
select tests.act_as(2);
select public.send_dm(tests.uid(1), 'reply from Bob', tests.req(3));
select tests.act_as(1);
select is(tests.lines(public.list_catch_up(null, null, 1)), 'dm:reply from Bob:Bob', 'the other side sees theirs');
select tests.act_as(2);
select is(public.set_reaction(null, null, 'laugh', true,
    tests.msg('second hello'))::text,
  '[{"mine": true, "count": 1, "reaction": "laugh"}]', 'a message can be reacted to');
select is(public.set_reaction(null, null, 'laugh', true, tests.msg('second hello'))::text,
  '[{"mine": true, "count": 1, "reaction": "laugh"}]', 'and reacting again changes nothing');
select tests.act_as(1);
select is(public.set_reaction(null, null, 'love', true, tests.msg('second hello'))::text,
  '[{"mine": false, "count": 1, "reaction": "laugh"}, {"mine": true, "count": 1, "reaction": "love"}]', 'the other person can react too');
reset role;
select is(count(*)::int, 0, 'a message reaction raises no notification')
  from bubble_private.notifications where kind = 'reaction';
select tests.act_as(3);
select throws_ilike($$select public.set_reaction(null, null, 'love', true, tests.msg('second hello'))$$,
  '%Message not found%', 'someone outside the conversation cannot react');
select throws_ilike($$select public.set_reaction(null, null, 'love', true)$$, '%Choose a post, a reply or a message%', 'a reaction needs a target');
select tests.act_as(2);
select public.set_reaction(null, null, 'laugh', false, tests.msg('second hello'));
select is(public.set_reaction(null, null, 'love', false, tests.msg('second hello'))::text,
  '[{"mine": false, "count": 1, "reaction": "love"}]', 'a reaction can be taken back');
select public.set_block(tests.uid(1), true);
select is(tests.lines(public.list_catch_up(null, null, 1)), 'event:Yoga:Bob', 'a blocked person''s messages vanish with the rest of what they did');
select throws_ilike($$select public.set_reaction(null, null, 'love', true, tests.msg('second hello'))$$,
  '%Message not found%', 'and cannot be reacted to');
select public.set_block(tests.uid(1), false);
reset role;
delete from bubble_private.messages;
delete from bubble_private.dm_threads;

-- Access follows the bubbles ------------------------------------------------------------------------------------
select tests.act_as(3);
select public.set_block(tests.uid(1), true);
select is(tests.lines(public.list_catch_up()), 'event:Yoga:Bob,post:update:Cara,post:Pho Bar:Bob', 'blocking someone hides what they did');
select tests.act_as(1);
select is(tests.lines(public.list_catch_up()),
  'event:Trail:Alice,event:Yoga:Bob,post:Pho Bar:Bob,post:major_update:Alice,post:update:Alice,post:update:Alice',
  'and hides the blocker''s from them');

reset role;
delete from bubble_private.posts where id = 'a0000000-0000-4000-8000-000000000004';
update bubble_private.event_occurrences set status = 'cancelled' where series_id = 'c0000000-0000-4000-8000-000000000001' and number = 1;
select tests.act_as(3);
select is(tests.lines(public.list_catch_up()), 'post:update:Cara', 'a deleted post and a cancelled event drop out');

reset role;
update bubble_private.members set status = 'left' where user_id = tests.uid(2) and bubble_id = 'b0000000-0000-4000-8000-000000000001';
select tests.act_as(2);
select is(tests.lines(public.list_catch_up()), 'event:Trail:Alice,post:major_update:Alice', 'leaving a bubble takes its items away');

reset role;
update bubble_private.bubbles set status = 'closed' where id = 'b0000000-0000-4000-8000-000000000002';
select tests.act_as(2);
select is(tests.lines(public.list_catch_up()), '', 'and so does closing it');

select * from finish();
rollback;
