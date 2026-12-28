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
create function tests.finish(media uuid, size bigint default 1000) returns void language plpgsql as $$
begin
  reset role;
  perform public.complete_upload(media, size, null);
end $$;
-- A finished photo for Bob in the given bubble; leaves the session acting as Bob.
create function tests.ready(bubble uuid default null) returns uuid language plpgsql as $$
declare id uuid;
begin
  perform tests.act_as(2);
  id := (public.begin_upload(coalesce(bubble, tests.get('bubble')), 'image/png', 1000, null, null, null, gen_random_uuid()))->>'mediaId';
  perform tests.finish(id, 900);
  perform tests.act_as(2);
  return id;
end $$;
-- Reads private tables for assertions: runs one single-column query as the test owner and returns its value as json.
create function tests.val(q text) returns jsonb language plpgsql security definer as $$
declare r jsonb;
begin execute 'select to_jsonb(x) from (' || q || ') t(x)' into r; return r; end $$;
create function tests.sid(key text) returns uuid language sql security definer as
  $$ select series_id from bubble_private.event_occurrences where id = tests.get(key) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (member), 3 Cara (outsider with her own bubble), 4 Dan (member, removed later)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Elsewhere', tests.uid(3));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001'), ('other', 'b0000000-0000-4000-8000-000000000002');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member'),
  (tests.get('bubble'), tests.uid(4), 'member'), (tests.get('other'), tests.uid(3), 'admin');

-- A fixed gathering -----------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'e1', (public.create_event(tests.get('bubble'), 'Pizza night', 'in_person', 'UTC', '19:30',
  array[current_date + 10], tests.req(1), 'Bring a friend', 'Bob''s place', null, 90))->>'id';
select is(public.get_event(tests.get('e1'))->>'status', 'confirmed', 'one date makes a confirmed gathering');
select is(public.get_event(tests.get('e1'))->>'organizerName', 'Bob', 'the organizer is shown');
select is((public.get_event(tests.get('e1'))->>'startsAt')::timestamptz, ((current_date + 10) + time '19:30') at time zone 'UTC',
  'the start is the local date and time in its zone');
select is(public.get_event(tests.get('e1'))->>'localTime', '19:30', 'the local time is kept');
select is(public.create_event(tests.get('bubble'), 'Pizza night', 'in_person', 'UTC', '19:30',
  array[current_date + 10], tests.req(1), 'Bring a friend', 'Bob''s place', null, 90)->>'id', tests.get('e1')::text,
  'retrying with the same request does not create a second gathering');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'Other', 'in_person', 'UTC', '19:30',
  array[current_date + 10], tests.req(1), '', 'Somewhere')$$, '%different input%', 'a request id cannot be reused for other input');
select is(tests.val($$select count(*) from bubble_private.event_occurrences where bubble_id = tests.get('bubble')$$), '1'::jsonb, 'only one gathering exists so far');

-- Validation ------------------------------------------------------------------------------------------
select throws_ilike($$select public.create_event(tests.get('bubble'), '  ', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x')$$,
  'Use 1–120 characters%', 'a title is required');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'virtual', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x')$$,
  'Choose in person or online.', 'the kind must be in person or online');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2))$$,
  'Enter a place%', 'an in-person gathering needs a place');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'online', 'UTC', '19:00', array[current_date + 3], tests.req(2))$$,
  'Enter a link%', 'an online gathering needs a link');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'online', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', null, 'http://meet.example/x')$$,
  'Enter a link that starts with https://%', 'links must be https');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'online', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', null, 'https://a b')$$,
  'Enter a link that starts with https://%', 'links cannot contain spaces');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'Mars/Base', '19:00', array[current_date + 3], tests.req(2), '', 'x')$$,
  'Choose a time zone.', 'the time zone must exist');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', '{}', tests.req(2), '', 'x')$$,
  'Choose a date.', 'a date is required');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3, current_date + 3], tests.req(2), '', 'x')$$,
  'Choose different dates.', 'proposed dates must differ');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date - 5], tests.req(2), '', 'x')$$,
  'Choose dates from yesterday%', 'dates in the past are rejected');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 2000], tests.req(2), '', 'x')$$,
  'Choose dates from yesterday%', 'dates more than five years away are rejected');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3, current_date + 4], tests.req(2), '', 'x', null, null, 'weekly', 3)$$,
  'Choose one date to repeat.', 'a repeating gathering needs a single date');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x', null, null, 'weekly', 1)$$,
  'Choose 2–52 gatherings.', 'a series needs 2 to 52 gatherings');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x', null, null, 'hourly', 3)$$,
  'Choose how often%', 'the repeat must be a known frequency');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x', null, null, null, 3)$$,
  'Choose how often%', 'a count without a repeat is rejected');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x', null, null, null, null, array['Only one'])$$,
  'Choose 2–10 options%', 'a choice poll needs at least two options');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x', null, null, null, null, array['Tacos', 'tacos'])$$,
  'Choose different options.', 'poll options must differ');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(2), '', 'x', null, 5)$$,
  'Choose a length%', 'a length under 15 minutes is rejected');
select tests.act_as(3);
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(3), '', 'x')$$,
  '%', 'an outsider cannot create a gathering');
select throws_ilike($$select public.get_event(tests.get('e1'))$$, 'Event not found.', 'an outsider cannot open a gathering');
select throws_ilike($$select public.list_events(tests.get('bubble'), 'upcoming')$$, '%', 'an outsider cannot list gatherings');
select throws_ilike($$select public.set_rsvp(tests.get('e1'), 'yes')$$, 'Event not found.', 'an outsider cannot RSVP');
select tests.act_as(2);
select throws_ilike($$select public.list_events(tests.get('bubble'), 'someday')$$, 'Choose upcoming%', 'the list scope is validated');

-- RSVPs -----------------------------------------------------------------------------------------------
select is(public.set_rsvp(tests.get('e1'), 'yes')->>'myResponse', 'yes', 'you can RSVP yes');
select tests.act_as(1);
select is(public.set_rsvp(tests.get('e1'), 'maybe')->>'myResponse', 'maybe', 'another member RSVPs maybe');
select tests.act_as(4);
select public.set_rsvp(tests.get('e1'), 'no');
select tests.act_as(2);
select is(public.get_event(tests.get('e1'))->'counts', '{"yes": 1, "maybe": 1, "no": 1}'::jsonb, 'counts are per answer');
select is(public.get_event(tests.get('e1'))->'responses'->0->>'name', 'Alice', 'RSVPs list names alphabetically');
select is(public.set_rsvp(tests.get('e1'), 'maybe')->>'myResponse', 'maybe', 'an RSVP can be changed');
select is(public.get_event(tests.get('e1'))->'counts'->>'yes', '0', 'changing it moves the count');
select is(public.set_rsvp(tests.get('e1'), null)->>'myResponse', null, 'an RSVP can be cleared');
select throws_ilike($$select public.set_rsvp(tests.get('e1'), 'probably')$$, 'Choose Yes, No or Maybe.', 'only yes, no or maybe are accepted');
select public.set_rsvp(tests.get('e1'), 'yes');

-- Series ----------------------------------------------------------------------------------------------
-- New York changes to daylight time on 2029-03-11, so a 6 pm gathering moves from 23:00 to 22:00 UTC.
insert into tests.kv select 'w1', (public.create_event(tests.get('bubble'), 'Run club', 'in_person', 'America/New_York', '18:00',
  array['2029-03-03'::date], tests.req(10), '', 'The park', null, 60, 'weekly', 4, array['Hills', 'Flat']))->>'id';
select is(public.get_event(tests.get('w1'))->'series'->>'count', '4', 'a series records its size');
select is(public.get_event(tests.get('w1'))->'series'->>'number', '1', 'the first gathering is number 1');
select is(tests.val($$select count(*) from bubble_private.event_occurrences where series_id = tests.sid('w1')$$), '4'::jsonb,
  'every gathering of the series exists up front');
select is(tests.val($$select array_agg(local_date order by number) from bubble_private.event_occurrences where series_id = tests.sid('w1')$$),
  '["2029-03-03", "2029-03-10", "2029-03-17", "2029-03-24"]'::jsonb, 'a weekly series steps by seven days');
select is(tests.val($$select array_agg(to_char(starts_at at time zone 'UTC', 'HH24:MI') order by number) from bubble_private.event_occurrences where series_id = tests.sid('w1')$$),
  '["23:00", "23:00", "22:00", "22:00"]'::jsonb, 'the local time holds across the daylight saving change');
select is(tests.val($$select count(*) from bubble_private.polls p join bubble_private.event_occurrences o on o.id = p.occurrence_id
  where o.series_id = tests.sid('w1') and p.kind = 'choice'$$), '4'::jsonb, 'each gathering has its own choice poll');
insert into tests.kv select 'mo', (public.create_event(tests.get('bubble'), 'Rent day', 'online', 'UTC', '09:00',
  array['2029-01-31'::date], tests.req(11), '', null, 'https://meet.example/rent', null, 'monthly', 4))->>'id';
select is(tests.val($$select array_agg(local_date order by number) from bubble_private.event_occurrences where series_id = tests.sid('mo')$$),
  '["2029-01-31", "2029-02-28", "2029-03-31", "2029-04-30"]'::jsonb, 'a monthly series clamps to short months and returns to the 31st');
insert into tests.kv select 'fo', (public.create_event(tests.get('bubble'), 'Walk', 'in_person', 'UTC', '07:00',
  array[current_date + 20], tests.req(12), '', 'Loop', null, null, 'fortnightly', 3))->>'id';
select is(tests.val($$select array_agg(local_date - (current_date + 20) order by number) from bubble_private.event_occurrences where series_id = tests.sid('fo')$$),
  '[0, 14, 28]'::jsonb, 'a fortnightly series steps by fourteen days');
insert into tests.kv select 'da', (public.create_event(tests.get('bubble'), 'Stand-up', 'in_person', 'UTC', '07:00',
  array[current_date + 30], tests.req(13), '', 'Desk', null, null, 'daily', 2))->>'id';
select is(tests.val($$select array_agg(local_date - (current_date + 30) order by number) from bubble_private.event_occurrences where series_id = tests.sid('da')$$),
  '[0, 1]'::jsonb, 'a daily series steps by one day');

-- Each gathering of a series has its own RSVPs and votes
select public.set_rsvp(tests.get('w1'), 'yes');
insert into tests.kv select 'w2', tests.val($$select id from bubble_private.event_occurrences where series_id = tests.sid('w1') and number = 2$$) #>> '{}';
select is(public.get_event(tests.get('w2'))->>'myResponse', null, 'the next gathering has no RSVP of its own yet');
select is(public.get_event(tests.get('w1'))->>'myResponse', 'yes', 'the first keeps its RSVP');
insert into tests.kv select 'w1hills', (public.get_event(tests.get('w1'))->'polls'->0->'options'->0->>'id');
insert into tests.kv select 'w1flat', (public.get_event(tests.get('w1'))->'polls'->0->'options'->1->>'id');
insert into tests.kv select 'w2hills', (public.get_event(tests.get('w2'))->'polls'->0->'options'->0->>'id');
select is(public.get_event(tests.get('w1'))->'polls'->0->'options'->0->>'label', 'Hills', 'choice options keep their order');
select public.vote(tests.get('w1hills'));
select is(public.get_event(tests.get('w2'))->'polls'->0->'options'->0->>'votes', '0', 'a vote on one gathering does not count on the next');
select is(public.vote(tests.get('w1flat'))->'polls'->0->'options'->0->>'votes', '0', 'a choice poll moves your vote to the new option');
select is(public.get_event(tests.get('w1'))->'polls'->0->'options'->1->>'votes', '1', 'the new option has the vote');
select is(public.get_event(tests.get('w1'))->'polls'->0->'options'->1->>'mine', 'true', 'your own vote is marked');
select is(public.vote(tests.get('w1hills'), false)->'polls'->0->'options'->1->>'votes', '1', 'withdrawing another option leaves your vote alone');
select is(public.vote(tests.get('w1flat'), false)->'polls'->0->'options'->1->>'votes', '0', 'withdrawing your option removes your vote');
select tests.act_as(1);
select public.vote(tests.get('w1hills'));
select is(public.get_event(tests.get('w1'))->'polls'->0->'options'->0->'voters'->0->>'name', 'Alice', 'a vote shows who cast it');
select tests.act_as(3);
select throws_ilike($$select public.vote(tests.get('w1hills'))$$, 'Event not found.', 'an outsider cannot vote');
select tests.act_as(2);

-- Editing one gathering leaves the series alone
select is(public.edit_event(tests.get('w2'), 'Run club (track)', '', 'in_person', 'The track', null, '2029-03-10', '18:30', 60, 1)->>'title', 'Run club (track)',
  'the organizer can edit one gathering');
select is(public.get_event(tests.get('w1'))->>'title', 'Run club', 'the others keep their title');
select is(to_char((public.get_event(tests.get('w2'))->>'startsAt')::timestamptz at time zone 'UTC', 'HH24:MI'), '23:30', 'a new time is converted in the event zone');
select is(public.get_event(tests.get('w2'))->>'version', '2', 'an edit bumps the version');
select throws_ilike($$select public.edit_event(tests.get('w2'), 'Again', '', 'in_person', 'The track', null, '2029-03-10', '18:30', 60, 1)$$,
  '%changed by someone else%', 'a stale edit is rejected');
select throws_ilike($$select public.edit_event(tests.get('w2'), 'Clash', '', 'in_person', 'The track', null, '2029-03-17', '18:00', 60, 2)$$,
  'Choose a different date%', 'moving onto another gathering’s day is rejected');
select throws_ilike($$select public.edit_event(tests.get('w2'), 'Bad', '', 'online', null, null, '2029-03-10', '18:00', 60, 2)$$,
  'Enter a link%', 'an edit keeps the location rules');
select tests.act_as(4);
select throws_ilike($$select public.edit_event(tests.get('w2'), 'Hijack', '', 'in_person', 'x', null, '2029-03-10', '18:00', 60, 2)$$,
  'Only the organizer%', 'a plain member cannot edit');
select throws_ilike($$select public.cancel_event(tests.get('w2'), 2)$$, 'Only the organizer%', 'a plain member cannot cancel');
select tests.act_as(2);

-- Cancelling ------------------------------------------------------------------------------------------
select is(public.cancel_event(tests.get('w2'), 2, true)->>'status', 'cancelled', 'cancelling with following cancels this gathering');
select is(tests.val($$select array_agg(status order by number) from bubble_private.event_occurrences where series_id = tests.sid('w1')$$),
  '["confirmed", "cancelled", "cancelled", "cancelled"]'::jsonb, 'and every later one, but not the earlier ones');
select throws_ilike($$select public.cancel_event(tests.get('w2'), 3)$$, 'Choose an event that is not cancelled.', 'a cancelled gathering cannot be cancelled again');
select throws_ilike($$select public.set_rsvp(tests.get('w2'), 'yes')$$, 'Choose a confirmed event%', 'a cancelled gathering takes no RSVPs');
select throws_ilike($$select public.vote(tests.get('w2hills'))$$, 'Choose an open poll.', 'a cancelled gathering takes no votes');
select throws_ilike($$select public.edit_event(tests.get('w2'), 'x', '', 'in_person', 'x', null, '2029-03-10', '18:00', 60, 3)$$,
  'Choose an event that is not cancelled.', 'a cancelled gathering cannot be edited');
select throws_ilike($$select public.cancel_event(tests.get('e1'), 1, true)$$, 'Choose an event that repeats.', 'only series can cancel following');
-- An admin who did not organize it may cancel
select tests.act_as(1);
select is(public.cancel_event(tests.get('da'), 1)->>'status', 'cancelled', 'a bubble admin can cancel any gathering');
select tests.act_as(2);

-- A date poll -----------------------------------------------------------------------------------------
insert into tests.kv select 'p1', (public.create_event(tests.get('bubble'), 'Game night', 'in_person', 'UTC', '20:00',
  array[current_date + 41, current_date + 40, current_date + 42], tests.req(20), '', 'Cara''s? no, Dan''s', null, null, null, null,
  array['Catan', 'Chess'], '{}', p_poll_closes => now() + interval '10 days'))->>'id';
select is(public.get_event(tests.get('p1'))->>'status', 'proposed', 'several dates make a proposed gathering');
select is(public.get_event(tests.get('p1'))->>'startsAt', null, 'a proposed gathering has no start yet');
select is(jsonb_array_length(public.get_event(tests.get('p1'))->'polls'), 2, 'it has a date poll and a choice poll');
select is(public.get_event(tests.get('p1'))->'polls'->0->>'kind', 'choice', 'polls are listed by kind');
select is(public.get_event(tests.get('p1'))->'polls'->1->>'kind', 'date', 'the date poll is listed');
insert into tests.kv select 'd' || n, public.get_event(tests.get('p1'))->'polls'->1->'options'->(n - 1)->>'id' from generate_series(1, 3) n;
select is((select to_char((o->>'startsAt')::timestamptz, 'YYYY-MM-DD') from jsonb_array_elements(public.get_event(tests.get('p1'))->'polls'->1->'options') o limit 1),
  to_char(current_date + 40, 'YYYY-MM-DD'), 'the earliest date comes first');
select is(public.get_event(tests.get('p1'))->'polls'->1->'options'->0->>'localDate', to_char(current_date + 40, 'YYYY-MM-DD'), 'a date option names its day in the event zone');
select throws_ilike($$select public.set_rsvp(tests.get('p1'), 'yes')$$, 'Choose a confirmed event%', 'RSVPs wait until the date is confirmed');
select tests.act_as(1);
select public.vote(tests.get('d1'));
select is(public.vote(tests.get('d2'))->'polls'->1->'options'->0->>'mine', 'true', 'a date poll lets you back several dates');
select is(public.get_event(tests.get('p1'))->'polls'->1->'options'->1->>'mine', 'true', 'both are marked as yours');
select is(public.vote(tests.get('d1'), false)->'polls'->1->'options'->0->>'votes', '0', 'a date vote can be withdrawn');
select public.vote(tests.get('d1'));
select tests.act_as(4);
select public.vote(tests.get('d1'));
select is(public.get_event(tests.get('p1'))->'polls'->1->'options'->0->>'votes', '2', 'votes are counted per date');
select throws_ilike($$select public.finalize_event(tests.get('p1'), tests.get('d1'), 1)$$, 'Only the organizer%', 'a plain member cannot finalize');
select tests.act_as(2);
select throws_ilike($$select public.finalize_event(tests.get('p1'), tests.get('d1'), 7)$$, '%changed by someone else%', 'finalizing checks the version');
select throws_ilike($$select public.finalize_event(tests.get('p1'), tests.uid(9), 1)$$, 'Choose one of the options that is still open.', 'the date must be one of the options');
select throws_ilike($$select public.finalize_event(tests.get('e1'), tests.get('d1'), 1)$$, 'Choose one of the options that is still open.', 'a confirmed gathering is not finalized');
select throws_ilike($$select public.finalize_event(tests.get('p1'), tests.get('w1hills'), 1)$$, 'Choose one of the options that is still open.', 'an option from another poll is rejected');
select throws_ilike($$select public.edit_event(tests.get('p1'), 'Game night', '', 'in_person', 'x', null, current_date + 40, '20:00', null, 1)$$,
  'Choose a date by finalizing the poll.', 'a proposed gathering gets its date from the poll');
select is(public.edit_event(tests.get('p1'), 'Game night!', 'Snacks', 'in_person', 'Dan''s', null, null, null, null, 1)->>'status', 'proposed',
  'a proposed gathering can still change its details');
select is(public.finalize_event(tests.get('p1'), tests.get('d2'), 2)->>'status', 'confirmed', 'the organizer finalizes a date');
select is((public.get_event(tests.get('p1'))->>'startsAt')::timestamptz, ((current_date + 41) + time '20:00') at time zone 'UTC', 'the chosen date becomes the start');
select is(public.get_event(tests.get('p1'))->>'localDate', to_char(current_date + 41, 'YYYY-MM-DD'), 'and the local date');
select is(public.get_event(tests.get('p1'))->'polls'->1->>'closed', 'true', 'the date poll closes');
select is(public.get_event(tests.get('p1'))->'polls'->1->'options'->1->>'chosen', 'true', 'the chosen date is marked');
select throws_ilike($$select public.vote(tests.get('d3'))$$, 'Choose an open poll.', 'a closed date poll takes no votes');
select is(public.set_rsvp(tests.get('p1'), 'yes')->>'myResponse', 'yes', 'RSVPs open once the date is confirmed');
select lives_ok($$select public.vote((public.get_event(tests.get('p1'))->'polls'->0->'options'->0->>'id')::uuid)$$, 'the choice poll stays open after finalizing');

-- Lists -----------------------------------------------------------------------------------------------
insert into tests.kv select 'past', (public.create_event(tests.get('bubble'), 'Yesterday', 'in_person', 'UTC', '00:00',
  array[current_date - 1], tests.req(30), '', 'Here'))->>'id';
insert into tests.kv select 'gone', (public.create_event(tests.get('bubble'), 'Never mind', 'in_person', 'UTC', '12:00',
  array[current_date + 5], tests.req(31), '', 'Here'))->>'id';
select public.cancel_event(tests.get('gone'), 1);
insert into tests.kv select 'prop', (public.create_event(tests.get('bubble'), 'Maybe sometime', 'in_person', 'UTC', '12:00',
  array[current_date + 50, current_date + 51], tests.req(32), '', 'Here', p_poll_closes => now() + interval '10 days'))->>'id';
select is((select array_agg(i->>'title') from jsonb_array_elements(public.list_events(tests.get('bubble'), 'upcoming', null, null, 6)->'items') i),
  array['Pizza night', 'Walk', 'Stand-up', 'Walk', 'Game night!', 'Walk'], 'upcoming lists confirmed gatherings soonest first');
select is((select count(*)::int from jsonb_array_elements(public.list_events(tests.get('bubble'), 'upcoming', null, null, 50)->'items') i
  where i->>'status' <> 'confirmed' or i->>'title' = 'Never mind'), 0, 'cancelled and proposed gatherings are not upcoming');
select is((select array_agg(i->>'title') from jsonb_array_elements(public.list_events(tests.get('bubble'), 'proposed')->'items') i),
  array['Maybe sometime'], 'proposed lists gatherings waiting for a date');
select is((select array_agg(i->>'title') from jsonb_array_elements(public.list_events(tests.get('bubble'), 'past')->'items') i),
  array['Run club', 'Run club', 'Run club (track)', 'Stand-up', 'Never mind', 'Yesterday'],
  'past lists finished and cancelled gatherings, most recent first');
select is(public.list_events(tests.get('bubble'), 'upcoming')->'items'->0->>'myResponse', 'yes', 'list items carry your answer');
select is(public.list_events(tests.get('bubble'), 'upcoming')->'items'->0->'counts'->>'yes', '1', 'list items carry counts');
select is(public.list_events(tests.get('bubble'), 'upcoming')->'items'->0->'responses', null, 'list items leave out the detail');
select is(public.list_events(tests.get('bubble'), 'upcoming', null, null, 2)->'nextCursor' is not null, true, 'a full page has a cursor');
select is((select array_agg(i->>'title') from jsonb_array_elements(public.list_events(tests.get('bubble'), 'upcoming', null, null, 2)->'items') i),
  array['Pizza night', 'Walk'], 'a page holds the requested number');
insert into tests.kv select 'cur_at', public.list_events(tests.get('bubble'), 'upcoming', null, null, 2)->'nextCursor'->>'at';
insert into tests.kv select 'cur_id', public.list_events(tests.get('bubble'), 'upcoming', null, null, 2)->'nextCursor'->>'id';
select is(public.list_events(tests.get('bubble'), 'upcoming', (select v from tests.kv where k = 'cur_at')::timestamptz, tests.get('cur_id'), 2)->'items'->0->>'title', 'Stand-up',
  'the cursor continues after the last item');
select throws_ilike($$select public.list_events(tests.get('bubble'), 'upcoming', now(), null)$$, 'Choose a complete cursor.', 'a half cursor is rejected');
select tests.act_as(3);
select is(public.list_events(tests.get('other'), 'upcoming')->'items', '[]'::jsonb, 'another bubble lists only its own gatherings');
select tests.act_as(2);

-- Removed members vanish from counts and access ---------------------------------------------------------
select tests.act_as(4);
select public.set_rsvp(tests.get('p1'), 'maybe');
select tests.act_as(2);
select is(public.get_event(tests.get('p1'))->'counts'->>'maybe', '1', 'a member’s RSVP counts');
reset role;
update bubble_private.members set status = 'removed' where bubble_id = tests.get('bubble') and user_id = tests.uid(4);
select tests.act_as(2);
select is(public.get_event(tests.get('p1'))->'counts'->>'maybe', '0', 'a removed member no longer counts');
select is((select count(*)::int from jsonb_array_elements(public.get_event(tests.get('p1'))->'responses') r where r->>'name' = 'Dan'), 0, 'or appears in the list');
select tests.act_as(4);
select throws_ilike($$select public.get_event(tests.get('p1'))$$, 'Event not found.', 'a removed member cannot open a gathering');
select throws_ilike($$select public.set_rsvp(tests.get('p1'), 'yes')$$, 'Event not found.', 'or RSVP');
select tests.act_as(2);

-- Pictures --------------------------------------------------------------------------------------------
insert into tests.kv select 'm' || n, tests.ready() from generate_series(1, 6) n;
select is(jsonb_array_length(public.add_event_media(tests.get('e1'), array[tests.get('m1'), tests.get('m2')], tests.req(40))->'attachments'), 2, 'a member can add pictures');
select is(jsonb_array_length(public.add_event_media(tests.get('e1'), array[tests.get('m1'), tests.get('m2')], tests.req(40))->'attachments'), 2, 'retrying does not add them twice');
select tests.act_as(1);
insert into tests.kv select 'a1', (select (public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, gen_random_uuid()))->>'mediaId');
select tests.finish(tests.get('a1'));
select tests.act_as(1);
select is(jsonb_array_length(public.add_event_media(tests.get('e1'), array[tests.get('a1')], tests.req(41))->'attachments'), 3, 'anyone in the bubble can add pictures to it');
select is(public.get_event(tests.get('e1'))->'attachments'->2->>'id', tests.get('a1')::text, 'pictures keep the order they were added');
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('m1')::text), true, 'members can read event pictures');
select throws_ilike($$select public.add_event_media(tests.get('e1'), array[tests.get('m1')], tests.req(42))$$, 'Choose files that finished uploading.', 'a picture goes on one gathering only');
select throws_ilike($$select public.add_event_media(tests.get('e1'), array[tests.get('m3')], tests.req(43))$$, 'Choose files that finished uploading.', 'you cannot add someone else’s upload');
select throws_ilike($$select public.add_event_media(tests.get('e1'), '{}', tests.req(44))$$, 'Choose at least one file.', 'at least one file is needed');
select tests.act_as(2);
select throws_ilike($$select public.add_event_media(tests.get('e1'), array[tests.get('m3'), tests.get('m3')], tests.req(45))$$, 'Choose each file once.', 'a file is chosen once');
select throws_ilike($$select public.add_event_media(tests.get('e1'), (select array_agg(gen_random_uuid()) from generate_series(1, 21)), tests.req(46))$$,
  'Use up to 20 files%', 'twenty pictures at a time');
select tests.act_as(3);
select throws_ilike($$select public.add_event_media(tests.get('e1'), array[tests.get('m3')], tests.req(47))$$, 'Event not found.', 'an outsider cannot add pictures');
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('m1')::text), false, 'or read them');
select tests.act_as(2);
select tests.act_as(1);
insert into tests.kv select 'ae', (public.create_event(tests.get('bubble'), 'Alice''s event', 'in_person', 'UTC', '10:00',
  array[current_date + 60], tests.req(60), '', 'Hers'))->>'id';
insert into tests.kv select 'a2', (public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, gen_random_uuid()))->>'mediaId';
select tests.finish(tests.get('a2'));
select tests.act_as(1);
select public.add_event_media(tests.get('ae'), array[tests.get('a2')], tests.req(61));
select tests.act_as(2);
select throws_ilike($$select public.remove_event_media(tests.get('a2'))$$, 'Only the organizer%', 'a member who is neither uploader nor organizer cannot remove a picture');
select is(jsonb_array_length(public.remove_event_media(tests.get('m2'))->'attachments'), 2, 'the uploader can remove their picture');
select tests.act_as(1);
select is(jsonb_array_length(public.remove_event_media(tests.get('a1'))->'attachments'), 1, 'the uploader can remove their own too');
select tests.act_as(2);
select throws_ilike($$select public.remove_event_media(tests.get('m6'))$$, 'Picture not found.', 'removing an unattached file finds nothing');
select is(public.add_event_media(tests.get('e1'), array[tests.get('m3')], tests.req(48))->'attachments'->1->>'id', tests.get('m3')::text, 'a new picture goes at the end');
-- Filling one up
insert into tests.kv select 'x' || n, tests.ready() from generate_series(1, 17) n;
select lives_ok($$select public.add_event_media(tests.get('e1'), array[tests.get('x1'), tests.get('x2'), tests.get('x3'), tests.get('x4')], tests.req(50))$$, 'four more pictures are accepted');
select lives_ok($$select public.add_event_media(tests.get('e1'), array[tests.get('x5'), tests.get('x6'), tests.get('x7'), tests.get('x8')], tests.req(51))$$, 'and four more');
select lives_ok($$select public.add_event_media(tests.get('e1'), array[tests.get('x9'), tests.get('x10'), tests.get('x11'), tests.get('x12')], tests.req(52))$$, 'and four more');
select lives_ok($$select public.add_event_media(tests.get('e1'), array[tests.get('x13'), tests.get('x14'), tests.get('x15'), tests.get('x16')], tests.req(53))$$, 'up to eighteen');
reset role;
insert into tests.kv select 'f' || n, gen_random_uuid() from generate_series(1, 181) n;
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state)
  select v::uuid, tests.get('bubble'), tests.uid(2), 'image/png', 1000, 'ready' from tests.kv where k ~ '^f[0-9]+$';
insert into bubble_private.attachments (media_id, occurrence_id, position)
  select v::uuid, tests.get('e1'), 100 + row_number() over () from tests.kv where k ~ '^f[0-9]+$';
select tests.act_as(2);
select throws_ilike($$select public.add_event_media(tests.get('e1'), array[tests.get('x17'), tests.get('m4')], tests.req(54))$$, 'Use up to 200 pictures%', 'a gathering holds at most 200 pictures');
reset role;
delete from bubble_private.attachments where media_id in (select v::uuid from tests.kv where k ~ '^f[0-9]+$');
select tests.act_as(2);
select is(jsonb_array_length(public.get_event(tests.get('e1'))->'attachments'), 18, 'a rejected batch adds none of its files');
-- The organizer or an admin may remove anyone's picture
select tests.act_as(1);
select is(jsonb_array_length(public.remove_event_media(tests.get('m1'))->'attachments'), 17, 'a bubble admin can remove any picture');
select tests.act_as(2);
reset role;
select is((select released_at is not null from bubble_private.media_objects where id = tests.get('m1')), true, 'a removed picture is released for cleanup');

-- Attachments belong to exactly one parent ---------------------------------------------------------------
select throws_ilike($$insert into bubble_private.attachments (media_id, post_id, occurrence_id, position)
  select id, gen_random_uuid(), tests.get('e1'), 0 from bubble_private.media_objects limit 1$$, '%', 'an attachment cannot have two parents');
select throws_ilike($$insert into bubble_private.attachments (media_id, position) select id, 0 from bubble_private.media_objects limit 1$$,
  '%', 'an attachment must have a parent');

-- Deleting a bubble’s gathering removes its data -----------------------------------------------------------
select is((select count(*)::int from bubble_private.votes v join bubble_private.polls p on p.id = v.poll_id where p.occurrence_id = tests.get('w1')) > 0, true, 'votes exist before deletion');
delete from bubble_private.event_occurrences where id = tests.get('w1');
select is((select count(*)::int from bubble_private.polls where occurrence_id = tests.get('w1')), 0, 'deleting a gathering removes its polls');
select is((select count(*)::int from bubble_private.votes where poll_id in (select id from bubble_private.polls where occurrence_id = tests.get('w1'))), 0, 'and their votes');

-- Access is only through the API -----------------------------------------------------------------------
select tests.act_as(2);
select throws_ilike($$select * from bubble_private.event_occurrences$$, '%', 'tables are not readable directly');
select throws_ilike($$select bubble_private.event_json(tests.get('e1'), tests.uid(2))$$, '%', 'helpers are not callable by clients');

select * from finish();
rollback;
