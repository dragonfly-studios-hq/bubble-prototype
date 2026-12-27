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
create function tests.opt(ev uuid, k text, pos int) returns uuid language sql security definer as
  $$ select o.id from bubble_private.poll_options o join bubble_private.polls p on p.id = o.poll_id
     where p.occurrence_id = ev and p.kind = k and o.position = pos $$;
create function tests.val(q text) returns jsonb language plpgsql security definer as $$
declare r jsonb;
begin execute 'select to_jsonb(x) from (' || q || ') t(x)' into r; return r; end $$;
create function tests.cover_key() returns text language sql security definer as
  $$ select object_key from bubble_private.media_objects where id = tests.get('cover') $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (member, host), 3 Cara (member), 4 Dan (outsider)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member'), (tests.get('bubble'), tests.uid(3), 'member');

-- A plan is also a post, so it has a conversation ---------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'one', (public.create_event(tests.get('bubble'), 'Picnic', 'in_person', 'UTC', '12:00',
  array[current_date + 20], tests.req(1), '', 'The park', p_description => 'Bring a blanket'))->>'id';
select is(public.get_event(tests.get('one'))->>'status', 'confirmed', 'one date and one place make a confirmed plan');
select is(public.get_event(tests.get('one'))->>'reminderMinutes', '120', 'the reminder defaults to two hours before');
select is(tests.val($$select kind || ': ' || body from bubble_private.posts where id = (select post_id from bubble_private.event_occurrences where id = tests.get('one'))$$)
  #>> '{}', 'plan: Bring a blanket', 'the host’s description becomes the plan’s post');
insert into tests.kv select 'one_post', public.get_event(tests.get('one'))->>'postId';
select is(public.get_post(tests.get('one_post'))->'post'->'plan'->>'title', 'Picnic', 'the post carries a summary of the plan');
select is(public.add_reply(tests.get('one_post'), null, 'Count me in', tests.req(2))->>'body', 'Count me in', 'people reply to a plan like any post');
select is(public.list_feed(tests.get('bubble'))->'items'->0->>'kind', 'plan', 'the plan shows up in the bubble’s conversation');
insert into tests.kv select 'plain', (public.create_event(tests.get('bubble'), 'Coffee', 'online', 'UTC', '09:00',
  array[current_date + 21], tests.req(3), '', null, 'https://example.test/c', p_reminder => null))->>'id';
select is(tests.val($$select body from bubble_private.posts where id = (select post_id from bubble_private.event_occurrences where id = tests.get('plain'))$$)
  #>> '{}', 'Coffee', 'with no description the post says the title');
select is(public.get_event(tests.get('plain'))->>'reminderMinutes', null, 'a host can choose no reminder');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00', array[current_date + 20],
  tests.req(4), '', 'x', null, null, null, null, '{}', '{}', null, 3)$$, 'Choose when to remind people.', 'a reminder is 5 minutes to a week before');
insert into tests.kv select 'series', (public.create_event(tests.get('bubble'), 'Run', 'in_person', 'UTC', '07:00',
  array[current_date + 20], tests.req(5), '', 'Track', null, null, 'weekly', 3))->>'id';
select is(public.get_event(tests.get('series'))->>'postId', null, 'a repeating plan has no post');

-- Dates and places become polls with a deadline -------------------------------------------------------------
insert into tests.kv select 'poll', (public.create_event(tests.get('bubble'), 'Dinner', 'in_person', 'UTC', '19:00',
  array[current_date + 30, current_date + 31], tests.req(6), 'Allergies?', null, null, 90, null, null, '{}',
  array['Luigi''s', 'Thai House', 'My place'], now() + interval '5 days'))->>'id';
select is(public.get_event(tests.get('poll'))->>'status', 'proposed', 'several dates make a proposed plan');
select is(public.get_event(tests.get('poll'))->>'placeOpen', 'true', 'several places leave the place open');
select is(public.get_event(tests.get('poll'))->>'place', null, 'and there is no place yet');
select is((select array_agg(p->>'kind' order by p->>'kind') from jsonb_array_elements(public.get_event(tests.get('poll'))->'polls') p),
  array['date', 'place'], 'there is a date poll and a place poll');
select is((select count(distinct p->>'closesAt')::int from jsonb_array_elements(public.get_event(tests.get('poll'))->'polls') p), 1,
  'both close at the host’s deadline');
insert into tests.kv select 'dated', (public.create_event(tests.get('bubble'), 'Hike', 'in_person', 'UTC', '08:00',
  array[current_date + 40], tests.req(7), '', null, null, null, null, null, '{}', array['North trail', 'South trail'],
  now() + interval '3 days'))->>'id';
select is(public.get_event(tests.get('dated'))->>'status', 'confirmed', 'one date with several places is confirmed');
select is(public.get_event(tests.get('dated'))->>'placeOpen', 'true', 'and only its place is open');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30, current_date + 31], tests.req(8), '', 'x')$$, 'Choose when voting closes.', 'a poll needs a deadline');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30, current_date + 31], tests.req(8), '', 'x', null, null, null, null, '{}', '{}', now() - interval '1 hour')$$,
  'Choose a voting deadline that has not passed.', 'the deadline cannot be in the past');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30, current_date + 31], tests.req(8), '', 'x', null, null, null, null, '{}', '{}', now() + interval '40 days')$$,
  'Choose a voting deadline before the plan starts.', 'the deadline is before the earliest date');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30], tests.req(8), '', 'x', null, null, null, null, '{}', '{}', now() + interval '1 day')$$,
  'Choose no voting deadline for a plan without a poll.', 'a plan with nothing to vote on has no deadline');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30], tests.req(8), '', null, null, null, null, null, '{}', array['Only one'], now() + interval '1 day')$$,
  'Choose 2–10 places, or enter one.', 'one place is not a poll');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30], tests.req(8), '', 'Here', null, null, null, null, '{}', array['A', 'B'], now() + interval '1 day')$$,
  'Enter a place, or let people vote on several.', 'a plan has a place or a place poll, not both');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'online', 'UTC', '12:00',
  array[current_date + 30], tests.req(8), '', null, 'https://example.test/x', null, null, null, '{}', array['A', 'B'], now() + interval '1 day')$$,
  'Choose in person to let people vote on places.', 'an online plan has no place poll');
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00',
  array[current_date + 30], tests.req(8), '', null, null, null, null, null, '{}', array['A', 'a'], now() + interval '1 day')$$,
  'Choose different places.', 'places must differ');

-- Voting and deciding -------------------------------------------------------------------------------------
select tests.act_as(3);
select public.vote(tests.opt(tests.get('poll'), 'place', 0), true);
select public.vote(tests.opt(tests.get('poll'), 'place', 1), true);
select is(tests.val($$select count(*)::int from bubble_private.votes where user_id = tests.uid(3) and kind = 'place'$$) #>> '{}', '2', 'people can vote for several places');
select public.vote(tests.opt(tests.get('poll'), 'date', 0), true);
select tests.act_as(1);
select public.vote(tests.opt(tests.get('poll'), 'place', 0), true);
select public.vote(tests.opt(tests.get('poll'), 'place', 1), true);
select tests.act_as(3);
select throws_ilike(format($$select public.finalize_event(%L, %L, 1)$$, tests.get('poll'), tests.opt(tests.get('poll'), 'place', 0)),
  '%', 'only the host or an admin decides');
reset role;
update bubble_private.polls set closes_at = now() - interval '1 minute' where occurrence_id = tests.get('poll');
select tests.act_as(3);
select throws_ilike(format($$select public.vote(%L, true)$$, tests.opt(tests.get('poll'), 'place', 2)),
  'Choose an open poll: voting has closed and the host decides.', 'nobody votes after the deadline');
select tests.act_as(2);
select is(public.finalize_event(tests.get('poll'), tests.opt(tests.get('poll'), 'place', 1), 1)->>'place', 'Thai House',
  'after the deadline the host settles a tie by picking a place');
select is(public.get_event(tests.get('poll'))->>'placeOpen', 'false', 'the place is no longer open');
select is(public.get_event(tests.get('poll'))->>'status', 'proposed', 'and the plan still waits for a date');
select is(public.finalize_event(tests.get('poll'), tests.opt(tests.get('poll'), 'date', 1), 2)->>'status', 'confirmed',
  'the host picks the date even though only one person voted');
select is((select bool_and((p->>'closed')::boolean) from jsonb_array_elements(public.get_event(tests.get('poll'))->'polls') p), true,
  'both polls are closed');
select throws_ilike(format($$select public.finalize_event(%L, %L, 3)$$, tests.get('poll'), tests.opt(tests.get('poll'), 'date', 0)),
  'Choose one of the options that is still open.', 'a poll is decided once');
select is(public.edit_event(tests.get('dated'), 'Hike', '', 'in_person', null, null, (current_date + 40)::date, '08:00', null, 1)->>'placeOpen', 'true',
  'editing a plan whose place is open can leave it open');
select is(public.edit_event(tests.get('dated'), 'Hike', '', 'in_person', 'North trail', null, (current_date + 40)::date, '08:00', null, 2)->>'placeOpen', 'false',
  'giving it a place settles the place poll');
select is((select (p->>'closed')::boolean from jsonb_array_elements(public.get_event(tests.get('dated'))->'polls') p where p->>'kind' = 'place'), true,
  'and closes it');

-- Reminders use the host’s choice ---------------------------------------------------------------------------
reset role;
insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, link, time_zone, local_time, local_date,
    starts_at, status, created_at, reminder_minutes)
  values ('e0000000-0000-4000-8000-000000000001', tests.get('bubble'), tests.uid(1), 'Soon', 'online', 'https://example.test/m',
    'UTC', '10:00', current_date + 1, now() + interval '90 minutes', 'confirmed', now() - interval '1 day', 120),
  ('e0000000-0000-4000-8000-000000000002', tests.get('bubble'), tests.uid(1), 'Later', 'online', 'https://example.test/m',
    'UTC', '10:00', current_date + 1, now() + interval '150 minutes', 'confirmed', now() - interval '1 day', 120),
  ('e0000000-0000-4000-8000-000000000003', tests.get('bubble'), tests.uid(1), 'Silent', 'online', 'https://example.test/m',
    'UTC', '10:00', current_date + 1, now() + interval '30 minutes', 'confirmed', now() - interval '1 day', null);
delete from bubble_private.notifications;
select is(bubble_private.enqueue_event_reminders(), 3, 'a plan inside its reminder window reminds each member (Alice, Bob and Cara)');
select is((select array_agg(distinct detail) from bubble_private.notifications where kind = 'reminder'), array['120m'], 'the reminder says how long before');
select is((select count(*)::int from bubble_private.notifications where event_id = 'e0000000-0000-4000-8000-000000000002'), 0, 'a plan outside the window waits');
select is((select count(*)::int from bubble_private.notifications where event_id = 'e0000000-0000-4000-8000-000000000003'), 0, 'a plan with no reminder sends none');
select is(bubble_private.enqueue_event_reminders(), 3, 'running again returns the same members but sends nothing new');
select is((select count(*)::int from bubble_private.notifications where kind = 'reminder'), 3, 'no duplicates');

-- A plan counts once -----------------------------------------------------------------------------------------
delete from bubble_private.notifications;
select tests.act_as(3);
select public.mark_bubble_seen(tests.get('bubble'));
select tests.act_as(2);
insert into tests.kv select 'fresh', (public.create_event(tests.get('bubble'), 'Fresh', 'in_person', 'UTC', '12:00',
  array[current_date + 22], tests.req(9), '', 'Here'))->>'id';
select tests.act_as(3);
select is((select (a->>'unread')::int from jsonb_array_elements(public.list_bubble_activity()) a), 1, 'a new plan is one unread item, not two');
select is(public.list_bubble_activity()->0->'last'->>'kind', 'event', 'and it is the bubble’s latest activity once');

-- Cover pictures ---------------------------------------------------------------------------------------------
reset role;
insert into tests.kv select 'cover', (public.create_generated_media(tests.uid(2), tests.get('bubble'), 'image/png', 1000, 512, 512))->>'mediaId';
select tests.act_as(2);
select is(bubble_media.can_read(tests.cover_key()), true,
  'whoever a suggestion was made for can preview it');
select tests.act_as(3);
select is(bubble_media.can_read(tests.cover_key()), false,
  'nobody else can');
select tests.act_as(2);
insert into tests.kv select 'covered', (public.create_event(tests.get('bubble'), 'Covered', 'in_person', 'UTC', '12:00',
  array[current_date + 23], tests.req(10), '', 'Here', null, null, null, null, '{}', '{}', null, 120, tests.get('cover')))->>'id';
select is(public.get_event(tests.get('covered'))->'cover'->>'id', tests.get('cover')::text, 'the chosen picture is the plan’s cover');
select tests.act_as(3);
select is(bubble_media.can_read(tests.cover_key()), true,
  'and the bubble can see it');
select tests.act_as(2);
select throws_ilike($$select public.create_event(tests.get('bubble'), 'x', 'in_person', 'UTC', '12:00', array[current_date + 20],
  tests.req(11), '', 'x', null, null, null, null, '{}', '{}', null, 120, tests.get('cover'))$$,
  'Choose a cover picture that finished uploading.', 'a cover can only be used once');
select tests.act_as(4);
select throws_ilike(format($$select public.create_event(%L, 'x', 'in_person', 'UTC', '12:00', array[current_date + 20], %L, '', 'x')$$,
  tests.get('bubble'), tests.req(12)), '%', 'outsiders cannot make plans');
reset role;
select throws_ilike(format($$select public.create_generated_media(%L, %L, 'image/png', 10, 1, 1)$$, tests.uid(4), tests.get('bubble')),
  'Bubble not found.', 'a suggestion can only be made for a member');

select * from finish();
rollback;
