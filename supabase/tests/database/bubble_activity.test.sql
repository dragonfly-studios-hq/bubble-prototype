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
-- The entry for one bubble ('b1' Brunch, 'b2' Hiking, 'b3' Empty).
create function tests.entry(b text) returns jsonb language sql stable as $$
  select e from jsonb_array_elements(public.list_bubble_activity()) e
  where e ->> 'bubbleId' = case b when 'b1' then 'b0000000-0000-4000-8000-000000000001'
    when 'b2' then 'b0000000-0000-4000-8000-000000000002' else 'b0000000-0000-4000-8000-000000000003' end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice hosts Brunch, Hiking and Empty. 2 Bob is in Brunch and Hiking (Hiking since an hour ago). 3 Cara is in Brunch. 4 Dan is in none.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Hiking', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000003', 'Empty', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(3), 'member', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin', now() - interval '10 days'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(2), 'member', now() - interval '1 hour'),
  ('b0000000-0000-4000-8000-000000000003', tests.uid(1), 'admin', now() - interval '10 days');

insert into bubble_private.posts (id, bubble_id, author_id, kind, body, created_at) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', 'First', now() - interval '3 hours'),
  ('a0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', tests.uid(3), 'update', E'Second\n\n   line', now() - interval '2 hours'),
  ('a0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', tests.uid(2), 'update', 'Bob''s own', now() - interval '1 hour'),
  ('a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000002', tests.uid(1), 'update', 'Before Bob joined', now() - interval '2 days'),
  ('a0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000002', tests.uid(1), 'update', 'After Bob joined', now() - interval '30 minutes');

-- New since you last opened it ----------------------------------------------------------------------------------
select tests.act_as(2);
select is(jsonb_array_length(public.list_bubble_activity()), 2, 'one entry for each bubble you are in');
select is((tests.entry('b1') ->> 'unread')::int, 2, 'others'' posts count, and your own do not');
select is((tests.entry('b2') ->> 'unread')::int, 1, 'and only what came after you joined');
select is(tests.entry('b1') -> 'last' ->> 'text', 'Bob''s own', 'the latest activity can be your own');
select is(tests.entry('b1') -> 'last' ->> 'mine', 'true', 'and says so');
select is(tests.entry('b1') -> 'last' -> 'actor' ->> 'displayName', 'Bob', 'it names who did it');
select is(tests.entry('b2') -> 'last' ->> 'text', 'After Bob joined', 'the preview is the newest post');
select is(tests.entry('b2') -> 'last' ->> 'mine', 'false', 'by someone else');

select tests.act_as(3);
select is(tests.entry('b1') -> 'last' ->> 'text', 'Bob''s own', 'everyone sees the same latest activity');
select is(tests.entry('b1') -> 'last' ->> 'mine', 'false', 'but only the person who did it sees it as theirs');
select is((tests.entry('b1') ->> 'unread')::int, 2, 'Cara has First and Bob''s post unread');

-- Opening a bubble marks it seen ------------------------------------------------------------------------------
select tests.act_as(2);
select public.mark_bubble_seen('b0000000-0000-4000-8000-000000000001');
select is((tests.entry('b1') ->> 'unread')::int, 0, 'opening a bubble clears it');
select is((tests.entry('b2') ->> 'unread')::int, 1, 'and only that one');
reset role;
insert into bubble_private.posts (bubble_id, author_id, kind, body, created_at)
  values ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', 'Fresh', now() + interval '10 seconds');
select tests.act_as(2);
select is((tests.entry('b1') ->> 'unread')::int, 1, 'something new afterwards is unread again');
select is(tests.entry('b1') -> 'last' ->> 'text', 'Fresh', 'and becomes the preview');
select tests.act_as(3);
select is((tests.entry('b1') ->> 'unread')::int, 3, 'marking is per person');

-- Previews --------------------------------------------------------------------------------------------------------------
reset role;
insert into bubble_private.posts (id, bubble_id, author_id, kind, body, created_at) values
  ('a0000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000001', tests.uid(1), 'update', repeat('x', 300), now() + interval '1 minute');
select tests.act_as(2);
select is(length(tests.entry('b1') -> 'last' ->> 'text'), 140, 'a long post is cut to 140 characters');
reset role;
update bubble_private.posts set body = E'Two\n\n   lines', created_at = now() + interval '2 minutes' where id = 'a0000000-0000-4000-8000-000000000006';
select tests.act_as(2);
select is(tests.entry('b1') -> 'last' ->> 'text', 'Two lines', 'white space is collapsed');
reset role;
insert into bubble_private.posts (id, bubble_id, author_id, kind, body, created_at) values
  ('a0000000-0000-4000-8000-000000000007', 'b0000000-0000-4000-8000-000000000001', tests.uid(3), 'activity', '', now() + interval '3 minutes');
insert into bubble_private.activities (post_id, activity_type, title) values ('a0000000-0000-4000-8000-000000000007', 'ate', 'Pho Bar');
select tests.act_as(2);
select is(tests.entry('b1') -> 'last' ->> 'text', 'Pho Bar', 'an activity previews by its title');
select is(tests.entry('b1') -> 'last' ->> 'postKind', 'activity', 'and says what kind of post it is');

reset role;
insert into bubble_private.event_series (id, bubble_id, organizer_id, frequency, occurrence_count, time_zone, local_time, anchor_date, created_at)
  values ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', tests.uid(3), 'weekly', 2, 'UTC', '12:00', current_date + 7, now() + interval '4 minutes');
insert into bubble_private.event_occurrences (bubble_id, series_id, number, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, status, created_at)
select 'b0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', n, tests.uid(3), 'Yoga', 'in_person', 'Park', 'UTC', '12:00',
  current_date + 7 * n, (current_date + 7 * n)::timestamptz + interval '12 hours', 'confirmed', now() + interval '4 minutes' from generate_series(1, 2) n;
select tests.act_as(2);
select is(tests.entry('b1') -> 'last' ->> 'text', 'Yoga', 'a get-together previews by its title');
select is(tests.entry('b1') -> 'last' ->> 'kind', 'event', 'and says it is one');
select is((tests.entry('b1') ->> 'unread')::int, 4, 'a repeating one counts once');

reset role;
update bubble_private.event_occurrences set status = 'cancelled' where series_id = 'c0000000-0000-4000-8000-000000000001';
select tests.act_as(2);
select is(tests.entry('b1') -> 'last' ->> 'text', 'Pho Bar', 'a cancelled get-together is skipped');
select is((tests.entry('b1') ->> 'unread')::int, 3, 'and not counted');

-- Empty bubbles, blocks and access --------------------------------------------------------------------------------
select tests.act_as(1);
select is(tests.entry('b3') -> 'last', 'null'::jsonb, 'an empty bubble has no activity');
select is((tests.entry('b3') ->> 'unread')::int, 0, 'and nothing new');
select tests.act_as(2);
select public.set_block(tests.uid(3), true);
select isnt(tests.entry('b1') -> 'last' ->> 'text', 'Pho Bar', 'blocking hides the person''s activity from the preview');
select is(tests.entry('b1') -> 'last' ->> 'text', 'Two lines', 'the preview falls back to what is visible');
select is((tests.entry('b1') ->> 'unread')::int, 2, 'and the count drops it');

select tests.act_as(4);
select is(public.list_bubble_activity(), '[]'::jsonb, 'someone in no bubble has none');
select throws_ilike($$select public.mark_bubble_seen('b0000000-0000-4000-8000-000000000001')$$, '%not found%', 'a non-member cannot mark a bubble');

reset role;
update bubble_private.members set status = 'left' where user_id = tests.uid(2) and bubble_id = 'b0000000-0000-4000-8000-000000000001';
update bubble_private.bubbles set status = 'closed' where id = 'b0000000-0000-4000-8000-000000000002';
select tests.act_as(2);
select is(public.list_bubble_activity(), '[]'::jsonb, 'leaving or closing a bubble removes it');

select * from finish();
rollback;
