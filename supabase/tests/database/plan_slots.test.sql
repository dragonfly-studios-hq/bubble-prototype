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
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('30000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.opt(ev uuid, k text, pos int) returns uuid language sql security definer as
  $$ select o.id from bubble_private.poll_options o join bubble_private.polls p on p.id = o.poll_id
     where p.occurrence_id = ev and p.kind = k and o.position = pos $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (member, host)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member');

create temp table kv (k text primary key, v text);
grant all on kv to authenticated;
select tests.act_as(2);

-- Every date has its own start and length ----------------------------------------------------------------
-- Given out of order: the options come back in date order, each with its own time.
insert into kv select 'slots', (public.create_event('b0000000-0000-4000-8000-000000000001', 'Dinner', 'in_person', 'UTC', '18:00',
  array[current_date + 11, current_date + 10], tests.req(1), '', 'Thai House', p_poll_closes => now() + interval '2 days',
  p_times => array['06:00', '18:00']::time[], p_durations => array[null, 90]::integer[]))->>'id';
select is((public.get_event((select v::uuid from kv where k = 'slots'))->'polls'->0->'options'->0->>'startsAt')::timestamptz,
  ((current_date + 10) + time '18:00') at time zone 'UTC', 'the earliest date keeps the time given for it');
select is(public.get_event((select v::uuid from kv where k = 'slots'))->'polls'->0->'options'->0->>'durationMinutes', '90',
  'and its own length');
select is(public.get_event((select v::uuid from kv where k = 'slots'))->'polls'->0->'options'->1->>'durationMinutes', null,
  'a date with no length has none');
select is((public.get_event((select v::uuid from kv where k = 'slots'))->'polls'->0->'options'->1->>'startsAt')::timestamptz,
  ((current_date + 11) + time '06:00') at time zone 'UTC', 'the later date can start earlier in the day');
select is(public.finalize_event((select v::uuid from kv where k = 'slots'), tests.opt((select v::uuid from kv where k = 'slots'), 'date', 0), 1)
  ->>'durationMinutes', '90', 'picking a date applies its length');
select is(public.get_event((select v::uuid from kv where k = 'slots'))->>'localTime', '18:00', 'and its start time');

insert into kv select 'later', (public.create_event('b0000000-0000-4000-8000-000000000001', 'Brunch', 'online', 'UTC', '10:00',
  array[current_date + 10, current_date + 11], tests.req(2), '', null, 'https://example.test/b', p_poll_closes => now() + interval '2 days',
  p_times => array['10:00', '07:30']::time[], p_durations => array[60, null]::integer[]))->>'id';
select is(public.finalize_event((select v::uuid from kv where k = 'later'), tests.opt((select v::uuid from kv where k = 'later'), 'date', 1), 1)
  ->>'localTime', '07:30', 'a later date with its own time becomes the plan’s time when picked');
select is(public.get_event((select v::uuid from kv where k = 'later'))->>'durationMinutes', null, 'and with no length, the plan has none');

select throws_ilike(format($$select public.create_event(%L, 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 11, current_date + 10], %L, '', 'x', p_poll_closes => %L::timestamptz,
  p_times => array['09:00', '18:00']::time[])$$, 'b0000000-0000-4000-8000-000000000001', tests.req(3),
  (current_date + 10) + time '19:00'), 'Choose a voting deadline before the plan starts.',
  'voting must close before the earliest date starts, not the first date given');
select throws_ilike(format($$select public.create_event(%L, 'x', 'in_person', 'UTC', '12:00', array[current_date + 10],
  %L, '', 'x', p_times => array['18:00', '09:00']::time[])$$, 'b0000000-0000-4000-8000-000000000001', tests.req(4)),
  'Choose a start time for each date.', 'there can’t be more times than dates');
select throws_ilike(format($$select public.create_event(%L, 'x', 'in_person', 'UTC', '12:00', array[current_date + 10],
  %L, '', 'x', p_durations => array[5]::integer[])$$, 'b0000000-0000-4000-8000-000000000001', tests.req(5)),
  'Choose a length between 15 minutes and 24 hours.', 'each length is 15 minutes to a day');
select is(public.get_event((select v::uuid from kv where k = 'slots'))->>'durationMinutes', '90', 'sanity: a rejected plan changes nothing');

-- One date, its own time and length ------------------------------------------------------------------------
insert into kv select 'single', (public.create_event('b0000000-0000-4000-8000-000000000001', 'Walk', 'in_person', 'UTC', '12:00',
  array[current_date + 12], tests.req(6), '', 'Park', p_times => array['08:15']::time[], p_durations => array[45]::integer[],
  p_place_lat => 37.77, p_place_lng => -122.42))->>'id';
select is(public.get_event((select v::uuid from kv where k = 'single'))->>'localTime', '08:15', 'one date takes the time given for it');
select is(public.get_event((select v::uuid from kv where k = 'single'))->>'durationMinutes', '45', 'and its length');

-- Places can be on a map -----------------------------------------------------------------------------------
select is(public.get_event((select v::uuid from kv where k = 'single'))->>'placeLat', '37.77', 'a place keeps where it is on the map');
select is(public.get_event((select v::uuid from kv where k = 'single'))->>'placeLng', '-122.42', 'in both coordinates');
select is(public.get_event((select v::uuid from kv where k = 'single'))->>'version', '1', 'sanity: version starts at 1');
select is(public.edit_event((select v::uuid from kv where k = 'single'), 'Walk', '', 'in_person', 'Park', null,
  current_date + 12, '08:15', 45, 1)->>'placeLat', '37.77', 'editing without touching the place keeps its pin');
select is(public.edit_event((select v::uuid from kv where k = 'single'), 'Walk', '', 'in_person', 'Lake', null,
  current_date + 12, '08:15', 45, 2)->>'placeLat', null, 'a new place without a pin has none');
select is(public.edit_event((select v::uuid from kv where k = 'single'), 'Walk', '', 'in_person', 'Pier', null,
  current_date + 12, '08:15', 45, 3, 37.8, -122.4)->>'placeLng', '-122.4', 'and one with a pin gets it');
select throws_ilike(format($$select public.create_event(%L, 'x', 'in_person', 'UTC', '12:00', array[current_date + 10],
  %L, '', 'x', p_place_lat => 37.7)$$, 'b0000000-0000-4000-8000-000000000001', tests.req(7)),
  'Choose a place on the map.', 'a pin needs both coordinates');
select throws_ilike(format($$select public.create_event(%L, 'x', 'in_person', 'UTC', '12:00', array[current_date + 10],
  %L, '', 'x', p_place_lat => 91, p_place_lng => 0)$$, 'b0000000-0000-4000-8000-000000000001', tests.req(8)),
  'Choose a place on the map.', 'and real ones');

insert into kv select 'places', (public.create_event('b0000000-0000-4000-8000-000000000001', 'Lunch', 'in_person', 'UTC', '12:00',
  array[current_date + 13], tests.req(9), '', null, p_places => array['Thai House', 'Pizza Place', '  ']::text[],
  p_poll_closes => now() + interval '2 days', p_places_lat => array[37.7, null, 1]::double precision[],
  p_places_lng => array[-122.4, null, 1]::double precision[]))->>'id';
select is(public.get_event((select v::uuid from kv where k = 'places'))->'polls'->0->'options'->0->>'latitude', '37.7',
  'a place option keeps its pin');
select is(public.get_event((select v::uuid from kv where k = 'places'))->'polls'->0->'options'->1->>'latitude', null,
  'one typed by hand has none, and a blank entry doesn’t shift the others');
select is(public.finalize_event((select v::uuid from kv where k = 'places'), tests.opt((select v::uuid from kv where k = 'places'), 'place', 0), 1)
  ->>'placeLng', '-122.4', 'picking a place brings its pin to the plan');

select * from finish();
rollback;
