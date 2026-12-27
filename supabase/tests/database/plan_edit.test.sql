begin;
select no_plan();

create temp table kv (k text primary key, v text);
grant all on kv to authenticated;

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
create function tests.ev() returns uuid language sql stable as $$ select v::uuid from kv where k = 'ev' $$;
create function tests.ver() returns int language sql stable as $$ select (public.get_event(tests.ev())->>'version')::int $$;
create function tests.chosen(k text) returns uuid language sql security definer as
  $$ select o.id from bubble_private.poll_options o join bubble_private.polls p on p.id = o.poll_id
     where p.occurrence_id = tests.ev() and p.kind = k and o.chosen $$;
create function tests.n(q text) returns int language plpgsql security definer as
  $$ declare r int; begin execute q into r; return r; end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (host), 3 Cara, 4 Dan (outside the bubble)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(3), 'member');

select tests.act_as(2);

insert into kv select 'ev', (public.create_event('b0000000-0000-4000-8000-000000000001', 'Dinner', 'in_person', 'UTC', '18:00',
  array[current_date + 10, current_date + 11], tests.req(1), '', null, p_poll_closes => now() + interval '2 days',
  p_places => array['Thai House', 'Pho Place']))->>'id';
select is(public.get_event(tests.ev())->>'status', 'proposed', 'sanity: the plan starts out undecided');
select is(public.get_event(tests.ev())->>'placeOpen', 'true', 'with its place open');

select tests.act_as(3);
select public.vote(tests.opt(tests.ev(), 'date', 1));
select public.vote(tests.opt(tests.ev(), 'place', 0));
select tests.act_as(2);

-- Choosing an option -------------------------------------------------------------------------------------------
select public.edit_plan(tests.ev(), tests.ver(), 'Dinner', '', 'in_person', null,
  array[current_date + 10, current_date + 11], array['18:00', '18:00']::time[], array[null, null]::integer[],
  array[tests.opt(tests.ev(), 'date', 0), tests.opt(tests.ev(), 'date', 1)], 2,
  array['Thai House', 'Pho Place'], array[null, null]::double precision[], array[null, null]::double precision[],
  array[tests.opt(tests.ev(), 'place', 0), tests.opt(tests.ev(), 'place', 1)], null);
select is(public.get_event(tests.ev())->>'status', 'confirmed', 'selecting a date confirms the plan');
select is((public.get_event(tests.ev())->>'startsAt')::timestamptz, ((current_date + 11) + time '18:00') at time zone 'UTC',
  'on that date');
select is(tests.chosen('date'), tests.opt(tests.ev(), 'date', 1), 'and marks it chosen');
select is(public.get_event(tests.ev())->'polls'->0->>'closed', 'true', 'which closes the date poll');
select is(public.get_event(tests.ev())->'polls'->0->'options'->1->>'votes', '1', 'and keeps its votes');
select is(public.get_event(tests.ev())->>'placeOpen', 'true', 'the place is still open');

-- Overriding the selection: only one option is chosen at a time
select public.edit_plan(tests.ev(), tests.ver(), 'Dinner', '', 'in_person', null,
  array[current_date + 10, current_date + 11], array['18:00', '18:00']::time[], array[null, null]::integer[],
  array[tests.opt(tests.ev(), 'date', 0), tests.opt(tests.ev(), 'date', 1)], 1,
  array['Thai House', 'Pho Place'], array[null, null]::double precision[], array[null, null]::double precision[],
  array[tests.opt(tests.ev(), 'place', 0), tests.opt(tests.ev(), 'place', 1)], 2);
select is(tests.chosen('date'), tests.opt(tests.ev(), 'date', 0), 'the host can pick another date');
select is(tests.n($q$select count(*)::int from bubble_private.poll_options where poll_id = (select id from bubble_private.polls where occurrence_id = tests.ev() and kind = 'date') and chosen$q$),
  1, 'and the old one is no longer chosen');
select is((public.get_event(tests.ev())->>'startsAt')::timestamptz, ((current_date + 10) + time '18:00') at time zone 'UTC',
  'the plan moves to it');
select is(public.get_event(tests.ev())->>'place', 'Pho Place', 'a place can be picked the same way');
select is(public.get_event(tests.ev())->>'placeOpen', 'false', 'which settles it');

-- Adding options and sending the poll again --------------------------------------------------------------------
select public.edit_plan(tests.ev(), tests.ver(), 'Dinner', '', 'in_person', null,
  array[current_date + 10, current_date + 11, current_date + 12], array['18:00', '18:00', '19:30']::time[],
  array[null, null, 60]::integer[],
  array[tests.opt(tests.ev(), 'date', 0), tests.opt(tests.ev(), 'date', 1), null], 1,
  array['Thai House', 'Pho Place'], array[null, null]::double precision[], array[null, null]::double precision[],
  array[tests.opt(tests.ev(), 'place', 0), tests.opt(tests.ev(), 'place', 1)], 2,
  true, false, now() + interval '3 days');
select is(jsonb_array_length(public.get_event(tests.ev())->'polls'->0->'options'), 3, 'a date can be added');
select is(public.get_event(tests.ev())->'polls'->0->>'closed', 'false', 'resending opens the poll again');
select ok((public.get_event(tests.ev())->'polls'->0->>'closesAt')::timestamptz > now() + interval '2 days 23 hours', 'with the new deadline');
select is(public.get_event(tests.ev())->'polls'->0->'options'->1->>'votes', '1', 'votes are kept');
select is(public.get_event(tests.ev())->>'status', 'confirmed', 'the plan keeps its date until another is picked');
select is(public.get_event(tests.ev())->'polls'->1->>'closed', 'true', 'the place poll was not touched');
select is(tests.n($q$select count(*)::int from bubble_private.replies r where r.post_id = (select post_id from bubble_private.event_occurrences where id = tests.ev())
    and r.author_id = tests.uid(2) and r.body like 'Voting is open again with 1 new date until %'$q$), 1,
  'the replies say voting is open again');

select tests.act_as(3);
select is(tests.n($q$select count(*)::int from bubble_private.notifications where user_id = tests.uid(3) and kind = 'event_updated'
    and event_id = tests.ev() and detail = 'poll'$q$), 1, 'members are told');
select tests.act_as(2);
select is(tests.n($q$select count(*)::int from bubble_private.notifications where user_id = tests.uid(2) and kind = 'event_updated'$q$), 0,
  'but not the host');

-- Title and notes alone say nothing -----------------------------------------------------------------------------
insert into kv select 'replies', tests.n($q$select count(*)::int from bubble_private.replies r where r.post_id = (select post_id from bubble_private.event_occurrences where id = tests.ev())$q$);
select public.edit_plan(tests.ev(), tests.ver(), 'Dinner out', 'Bring cash', 'in_person', null,
  array[current_date + 10, current_date + 11, current_date + 12], array['18:00', '18:00', '19:30']::time[],
  array[null, null, 60]::integer[],
  array[tests.opt(tests.ev(), 'date', 0), tests.opt(tests.ev(), 'date', 1), tests.opt(tests.ev(), 'date', 2)], 1,
  array['Thai House', 'Pho Place'], array[null, null]::double precision[], array[null, null]::double precision[],
  array[tests.opt(tests.ev(), 'place', 0), tests.opt(tests.ev(), 'place', 1)], 2);
select is(public.get_event(tests.ev())->>'title', 'Dinner out', 'the title changes');
select is(tests.n($q$select count(*)::int from bubble_private.replies r where r.post_id = (select post_id from bubble_private.event_occurrences where id = tests.ev())$q$),
  (select v::int from kv where k = 'replies'),
  'without another entry in the replies');

-- Deleting an option with votes -----------------------------------------------------------------------------------
select public.edit_plan(tests.ev(), tests.ver(), 'Dinner out', 'Bring cash', 'in_person', null,
  array[current_date + 10, current_date + 12], array['18:00', '19:30']::time[], array[null, 60]::integer[],
  array[tests.opt(tests.ev(), 'date', 0), tests.opt(tests.ev(), 'date', 2)], 1,
  array['Thai House', 'Pho Place'], array[null, null]::double precision[], array[null, null]::double precision[],
  array[tests.opt(tests.ev(), 'place', 0), tests.opt(tests.ev(), 'place', 1)], 2);
select is(jsonb_array_length(public.get_event(tests.ev())->'polls'->0->'options'), 2, 'a date with votes can be removed');
select is(tests.n($q$select count(*)::int from bubble_private.votes where user_id = tests.uid(3) and kind = 'date'$q$), 0, 'its votes go with it');
select is(public.get_event(tests.ev())->'polls'->0->'options'->1->>'durationMinutes', '60', 'the others keep their own length');

-- Going back to one option and to none selected --------------------------------------------------------------------
select public.edit_plan(tests.ev(), tests.ver(), 'Dinner out', 'Bring cash', 'in_person', null,
  array[current_date + 10, current_date + 12], array['18:00', '19:30']::time[], array[null, 60]::integer[],
  array[tests.opt(tests.ev(), 'date', 0), tests.opt(tests.ev(), 'date', 1)], null,
  array['Thai House', 'Pho Place'], array[null, null]::double precision[], array[null, null]::double precision[],
  array[tests.opt(tests.ev(), 'place', 0), tests.opt(tests.ev(), 'place', 1)], null);
select is(public.get_event(tests.ev())->>'status', 'proposed', 'with no date selected the plan is undecided');
select is(public.get_event(tests.ev())->>'startsAt', null, 'and has no time');
select is(public.get_event(tests.ev())->>'placeOpen', 'true', 'and no place selected leaves the place open');
select is(public.get_event(tests.ev())->>'place', null, 'with none');
select is(tests.n($q$select count(*)::int from bubble_private.poll_options o join bubble_private.polls p on p.id = o.poll_id
    where p.occurrence_id = tests.ev() and o.chosen$q$), 0, 'and nothing chosen');

select public.edit_plan(tests.ev(), tests.ver(), 'Dinner out', 'Bring cash', 'in_person', null,
  array[current_date + 12], array['19:30']::time[], array[60]::integer[], array[null]::uuid[], null,
  array['Pho Place'], array[37.7]::double precision[], array[-122.4]::double precision[], array[null]::uuid[], null);
select is(tests.n($q$select count(*)::int from bubble_private.polls where occurrence_id = tests.ev()$q$), 0, 'one date and one place need no poll');
select is(public.get_event(tests.ev())->>'status', 'confirmed', 'and are selected');
select is(public.get_event(tests.ev())->>'placeLat', '37.7', 'the place keeps its pin');

-- Rules ---------------------------------------------------------------------------------------------------------------
select throws_ilike(format($$select public.edit_plan(%L, 1, 'x', '', 'in_person', null, array[current_date + 12], array['19:30']::time[],
  array[60]::integer[], array[null]::uuid[], 1, array['x'], array[null]::double precision[], array[null]::double precision[],
  array[null]::uuid[], 1)$$, tests.ev()), 'This event was changed by someone else%', 'an out of date form is refused');
select throws_ilike(format($$select public.edit_plan(%L, %s, 'x', '', 'in_person', null, array[current_date + 12, current_date + 13],
  array['19:30', '19:30']::time[], array[60, 60]::integer[], array[null, null]::uuid[], null, array['x'],
  array[null]::double precision[], array[null]::double precision[], array[null]::uuid[], 1, true, false,
  now() - interval '1 day')$$, tests.ev(), tests.ver()), 'Choose a voting deadline that has not passed.',
  'the deadline has to be ahead');
select throws_ilike(format($$select public.edit_plan(%L, %s, 'x', '', 'in_person', null, array[current_date + 12],
  array['19:30']::time[], array[60]::integer[], array[null]::uuid[], 1, array['x'], array[null]::double precision[],
  array[null]::double precision[], array[null]::uuid[], 1, true, false, now() + interval '1 day')$$, tests.ev(), tests.ver()),
  'Choose at least two dates to vote on.', 'one date can’t be voted on');
select throws_ilike(format($$select public.edit_plan(%L, %s, 'x', '', 'in_person', null, array[current_date + 12, current_date + 12],
  array['19:30', '19:30']::time[], array[60, 60]::integer[], array[null, null]::uuid[], null, array['x'],
  array[null]::double precision[], array[null]::double precision[], array[null]::uuid[], 1)$$, tests.ev(), tests.ver()),
  'Choose different dates.', 'dates must differ');
select throws_ilike(format($$select public.edit_plan(%L, %s, 'x', '', 'in_person', null, array[current_date + 12],
  array['19:30']::time[], array[60]::integer[], array[null]::uuid[], 1, array['x', 'X'], array[null, null]::double precision[],
  array[null, null]::double precision[], array[null, null]::uuid[], null)$$, tests.ev(), tests.ver()),
  'Choose different places.', 'and so must places');
select throws_ilike(format($$select public.edit_plan(%L, %s, 'x', '', 'in_person', null, array[current_date + 12],
  array['19:30']::time[], array[60]::integer[], array['00000000-0000-4000-8000-0000000000aa']::uuid[], 1, array['x'],
  array[null]::double precision[], array[null]::double precision[], array[null]::uuid[], 1)$$, tests.ev(), tests.ver()),
  'Choose dates that are still on the plan.', 'an option that isn’t on the plan is refused');

select tests.act_as(3);
select throws_ilike(format($$select public.edit_plan(%L, %s, 'x', '', 'in_person', null, array[current_date + 12],
  array['19:30']::time[], array[60]::integer[], array[null]::uuid[], 1, array['x'], array[null]::double precision[],
  array[null]::double precision[], array[null]::uuid[], 1)$$, tests.ev(), tests.ver()),
  'Only the organizer or a bubble admin can change an event.', 'only the host or an admin can edit');
select tests.act_as(1);
select lives_ok(format($$select public.edit_plan(%L, %s, 'Admin edit', '', 'in_person', null, array[current_date + 12],
  array['19:30']::time[], array[60]::integer[], array[null]::uuid[], 1, array['Pho Place'], array[null]::double precision[],
  array[null]::double precision[], array[null]::uuid[], 1)$$, tests.ev(), tests.ver()), 'an admin can edit');

select * from finish();
rollback;
