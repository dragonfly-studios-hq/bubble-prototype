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
create function tests.titles(j jsonb) returns text language sql immutable as
  $$ select coalesce(string_agg(x ->> 'title', ',' order by o), '') from jsonb_array_elements(j -> 'items') with ordinality t(x, o) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice is in Brunch and Hiking, 2 Bob only in Brunch, 3 Cara is in neither.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Hiking', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin');

-- Hiking has the second, fourth and sixth gathering; Brunch the first and third. One is over, one cancelled, one still a poll.
insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, duration_minutes, status)
select b, tests.uid(1), t, 'in_person', 'Somewhere', 'UTC', '12:00', (now() + d)::date, now() + d, 60, s
from (values
  ('b0000000-0000-4000-8000-000000000001'::uuid, 'One',       interval '1 day',  'confirmed'),
  ('b0000000-0000-4000-8000-000000000002'::uuid, 'Two',       interval '2 days', 'confirmed'),
  ('b0000000-0000-4000-8000-000000000001'::uuid, 'Three',     interval '3 days', 'confirmed'),
  ('b0000000-0000-4000-8000-000000000002'::uuid, 'Four',      interval '4 days', 'confirmed'),
  ('b0000000-0000-4000-8000-000000000001'::uuid, 'Over',      interval '-2 days', 'confirmed'),
  ('b0000000-0000-4000-8000-000000000001'::uuid, 'Cancelled', interval '5 days', 'cancelled')) v(b, t, d, s);
insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, status)
  values ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'Poll', 'in_person', 'Somewhere', 'UTC', '12:00', 'proposed');

select tests.act_as(1);
select is(tests.titles(public.list_upcoming_plans()), 'One,Two,Three,Four',
  'plans from every bubble, soonest first, without finished, cancelled or undecided ones');
select is((public.list_upcoming_plans() ->> 'total')::int, 4, 'the total counts them all');

select is(tests.titles(public.list_upcoming_plans(null, null, 2)), 'One,Two', 'a page stops at the limit');
select is((public.list_upcoming_plans(null, null, 2) ->> 'total')::int, 4, 'and still reports the full total');
select is(tests.titles(public.list_upcoming_plans((public.list_upcoming_plans(null, null, 2) -> 'nextCursor' ->> 'at')::timestamptz,
    (public.list_upcoming_plans(null, null, 2) -> 'nextCursor' ->> 'id')::uuid, 2)), 'Three,Four', 'the cursor continues where it stopped');
select is(public.list_upcoming_plans((public.list_upcoming_plans(null, null, 2) -> 'nextCursor' ->> 'at')::timestamptz,
    (public.list_upcoming_plans(null, null, 2) -> 'nextCursor' ->> 'id')::uuid, 2) -> 'nextCursor', 'null'::jsonb, 'and the last page has no cursor');
select throws_ilike($$select public.list_upcoming_plans(now(), null)$$, '%complete cursor%', 'half a cursor is refused');

select tests.act_as(2);
select is(tests.titles(public.list_upcoming_plans()), 'One,Three', 'a member sees only their own bubbles');
select ok(public.list_upcoming_plans() -> 'items' -> 0 ? 'myResponse', 'each plan carries the viewer''s answer');
select public.set_rsvp((public.list_upcoming_plans() -> 'items' -> 0 ->> 'id')::uuid, 'maybe');
select is(public.list_upcoming_plans() -> 'items' -> 0 ->> 'myResponse', 'maybe', 'which follows their RSVP');

select tests.act_as(3);
select is(public.list_upcoming_plans() -> 'items', '[]'::jsonb, 'someone in no bubble sees nothing');
select is((public.list_upcoming_plans() ->> 'total')::int, 0, 'and a total of zero');

reset role;
update bubble_private.members set status = 'left' where user_id = tests.uid(2);
select tests.act_as(2);
select is(tests.titles(public.list_upcoming_plans()), '', 'leaving a bubble takes its plans away');

reset role;
update bubble_private.bubbles set status = 'closed' where id = 'b0000000-0000-4000-8000-000000000002';
select tests.act_as(1);
select is(tests.titles(public.list_upcoming_plans()), 'One,Three', 'and so does closing it');

select * from finish();
rollback;
