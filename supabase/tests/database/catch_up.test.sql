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
-- kind:title-or-post-kind:actor, newest first
create function tests.lines(j jsonb) returns text language sql immutable as
  $$ select coalesce(string_agg(x ->> 'kind' || ':' || coalesce(x ->> 'title', x ->> 'postKind') || ':' || (x -> 'actor' ->> 'displayName'), ',' order by o), '')
     from jsonb_array_elements(j -> 'items') with ordinality t(x, o) $$;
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

-- What others did, newest first -------------------------------------------------------------------------------
select tests.act_as(2);
select is(tests.lines(public.list_catch_up()),
  'event:Trail:Alice,post:update:Cara,post:major_update:Alice,post:update:Alice,post:update:Alice',
  'Bob sees what others posted or planned in every bubble he is in, newest first, and nothing of his own');
select is((public.list_catch_up() -> 'items' -> 0 ->> 'kind'), 'event', 'each item says whether it is a post or an event');
select is(public.list_catch_up() -> 'items' -> 0 -> 'bubble' ->> 'name', 'Hiking', 'and names the bubble');

select tests.act_as(3);
select is(tests.lines(public.list_catch_up()), 'event:Yoga:Bob,post:Pho Bar:Bob,post:update:Alice',
  'Cara sees only what happened after she joined, not her own post, and a repeating event once');
select is(public.list_catch_up() -> 'items' -> 1 ->> 'activityType', 'ate', 'an activity carries its type and title');

select tests.act_as(1);
select is(tests.lines(public.list_catch_up()), 'event:Yoga:Bob,post:update:Cara,post:Pho Bar:Bob', 'a host sees the same as anyone else');

select tests.act_as(4);
select is(public.list_catch_up() -> 'items', '[]'::jsonb, 'someone in no bubble sees nothing');
select is((public.list_catch_up() ->> 'unread')::int, 0, 'and has nothing unread');

-- Paging -----------------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(tests.lines(public.list_catch_up(null, null, 2)), 'event:Trail:Alice,post:update:Cara', 'a page stops at the limit');
select is(tests.lines(public.list_catch_up((public.list_catch_up(null, null, 2) -> 'nextCursor' ->> 'at')::timestamptz,
    (public.list_catch_up(null, null, 2) -> 'nextCursor' ->> 'id')::uuid, 2)), 'post:major_update:Alice,post:update:Alice',
  'the cursor continues where it stopped');
select is(public.list_catch_up((public.list_catch_up(null, null, 4) -> 'nextCursor' ->> 'at')::timestamptz,
    (public.list_catch_up(null, null, 4) -> 'nextCursor' ->> 'id')::uuid, 4) -> 'nextCursor', 'null'::jsonb, 'the last page has no cursor');
select throws_ilike($$select public.list_catch_up(now(), null)$$, '%complete cursor%', 'half a cursor is refused');

-- Unread -----------------------------------------------------------------------------------------------------
select tests.act_as(3);
select is((public.list_catch_up() ->> 'unread')::int, 3, 'everything is unread at first, counted across all pages');
select is((public.list_catch_up(null, null, 1) ->> 'unread')::int, 3, 'even when only one is returned');
select public.mark_catch_up_seen();
select is((public.list_catch_up() ->> 'unread')::int, 0, 'opening it marks everything seen');
select is((select count(*)::int from jsonb_array_elements(public.list_catch_up() -> 'items') x where (x ->> 'unread')::boolean), 0, 'and no item is flagged');
reset role;
insert into bubble_private.posts (bubble_id, author_id, kind, body) values ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', 'Fresh');
select tests.act_as(3);
select is((public.list_catch_up() ->> 'unread')::int, 1, 'something new afterwards is unread');
select is(public.list_catch_up() -> 'items' -> 0 ->> 'unread', 'true', 'and flagged');
select tests.act_as(4);
select lives_ok($$select public.mark_catch_up_seen()$$, 'marking seen works for anyone');

-- Access follows the bubbles ------------------------------------------------------------------------------------
select tests.act_as(3);
select public.set_block(tests.uid(1), true);
select is(tests.lines(public.list_catch_up()), 'event:Yoga:Bob,post:Pho Bar:Bob', 'blocking someone hides what they did');
select tests.act_as(1);
select is(tests.lines(public.list_catch_up()), 'event:Yoga:Bob,post:Pho Bar:Bob', 'and hides the blocker''s from them');

reset role;
delete from bubble_private.posts where id = 'a0000000-0000-4000-8000-000000000004';
update bubble_private.event_occurrences set status = 'cancelled' where series_id = 'c0000000-0000-4000-8000-000000000001' and number = 1;
select tests.act_as(3);
select is(tests.lines(public.list_catch_up()), '', 'a deleted post and a cancelled event drop out');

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
