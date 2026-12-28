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
create function tests.b() returns uuid language sql immutable as $$ select 'b0000000-0000-4000-8000-000000000001'::uuid $$;
create function tests.e() returns uuid language sql immutable as $$ select 'e0000000-0000-4000-8000-000000000001'::uuid $$;
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.house() returns jsonb language sql stable as $$ select public.get_event(tests.e()) -> 'house' $$;
create function tests.phase() returns text language sql stable as $$ select public.get_event(tests.e()) ->> 'phase' $$;
create function tests.need(t text) returns uuid language sql stable security definer as $$ select id from bubble_private.event_needs where title = t $$;
create function tests.names(j jsonb) returns text language sql immutable as $$ select string_agg(x ->> 'displayName', ',') from jsonb_array_elements(j) x $$;
create function tests.told(n int, k text) returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications where user_id = tests.uid(n) and kind = k $$;
create function tests.inbox(k text) returns int language sql stable as
  $$ select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') i where i ->> 'kind' = k $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Ana hosts dinner. 2 Bob runs the bubble. 3 Cara, 4 Dan and 5 Eve are members. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role) values (tests.b(), tests.uid(2), 'admin'),
  (tests.b(), tests.uid(1), 'member'), (tests.b(), tests.uid(3), 'member'), (tests.b(), tests.uid(4), 'member'), (tests.b(), tests.uid(5), 'member');
create function tests.plan(s timestamptz) returns void language sql as $$
  insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, duration_minutes, status)
    values (tests.e(), tests.b(), tests.uid(1), 'Dinner', 'in_person', 'Ana’s', 'UTC', (s at time zone 'UTC')::time(0), (s at time zone 'UTC')::date, s, 120, 'confirmed') $$;
select tests.plan(now() + interval '1 day');
insert into bubble_private.rsvps (occurrence_id, user_id, response) values (tests.e(), tests.uid(1), 'yes'), (tests.e(), tests.uid(3), 'yes'),
  (tests.e(), tests.uid(4), 'maybe'), (tests.e(), tests.uid(5), 'no');

-- Before the night -----------------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(tests.phase(), 'planned', 'a night starts out planned');
select is(public.get_event(tests.e()) ->> 'hosting', 'false', 'running the bubble doesn’t make you the host');
select throws_ok($$ select public.say_to_guests(tests.e(), 'hi') $$, 'Only the host can do that.');
select throws_ok($$ select public.add_house_need(tests.e(), 'Ice', tests.req(1)) $$, 'Only the host can do that.');
select throws_ok($$ select public.open_door(tests.e()) $$, 'Only the host can do that.');
select throws_ok($$ select public.last_call(tests.e()) $$, 'Only the host can do that.');
select throws_ok($$ select public.set_cohost(tests.e(), tests.uid(3), true) $$, 'Only the host can do that.');
select tests.act_as(6);
select throws_ok($$ select public.arrive(tests.e()) $$, 'Event not found.');
select throws_ok($$ select public.set_guest_note(tests.e(), 'x') $$, 'Event not found.');
select throws_ok($$ select * from bubble_private.event_guest_notes $$, '42501');
select is(has_function_privilege('anon', 'public.open_door(uuid, text)', 'execute'), false, 'signed-out people can’t open doors');

select tests.act_as(1);
select is(public.get_event(tests.e()) ->> 'hosting', 'true', 'whoever planned it is the host');
select is(public.say_to_guests(tests.e(), '  Bring a jumper  ') -> 'house' -> 'words' ->> 'text', 'Bring a jumper', 'the host speaks');
select throws_ok($$ select public.say_to_guests(tests.e(), ' ') $$, 'Use 1–200 characters for your words.');
select public.say_to_guests(tests.e(), 'Bring two');
select is(tests.house() -> 'words' ->> 'text', 'Bring two', 'only the latest words are kept');
select is(array[tests.told(1, 'host_said'), tests.told(2, 'host_said'), tests.told(3, 'host_said'), tests.told(4, 'host_said'), tests.told(5, 'host_said')],
  array[0, 0, 1, 1, 0], 'yes and maybe hear it once, and nobody else');
select public.add_house_need(tests.e(), ' Ice ', tests.req(1));
select is(jsonb_array_length(public.add_house_need(tests.e(), 'Ice', tests.req(1)) -> 'house' -> 'needs'), 1, 'a retry adds it once');
select public.add_house_need(tests.e(), 'Chairs', tests.req(2));
select throws_ok($$ select public.add_house_need(tests.e(), '', tests.req(3)) $$, 'Use 1–60 characters for what you need.');
select throws_ok($$ select public.open_door(tests.e()) $$, 'You can open the door from three hours before.');
select throws_ok($$ select public.last_call(tests.e()) $$, 'Choose a get-together that has started.');
select throws_ok($$ select public.set_cohost(tests.e(), tests.uid(6), true) $$, 'Choose someone else in this bubble.');

select tests.act_as(3);
select is(public.claim_house_need(tests.need('Ice'), true) -> 'house' -> 'needs' -> 0 -> 'claimedBy' ->> 'displayName', 'Cara', 'a guest takes one');
select throws_ok($$ select public.remove_house_need(tests.need('Ice')) $$, 'Only the host can do that.');
select is(public.set_guest_note(tests.e(), ' No peanuts ') -> 'house' ->> 'myNote', 'No peanuts', 'a guest leaves a note');
select is(tests.house() -> 'guestNotes', 'null'::jsonb, 'guests can’t read the notes');
select tests.act_as(4);
select throws_ok($$ select public.claim_house_need(tests.need('Ice'), true) $$, 'Cara already has that.');
select throws_ok($$ select public.claim_house_need(tests.need('Ice'), false) $$, 'Cara already has that.');
select is(position('peanuts' in public.get_event(tests.e())::text), 0, 'another guest never receives it');
select tests.act_as(2);
select is(position('peanuts' in public.get_event(tests.e())::text), 0, 'nor does the bubble’s admin');
select tests.act_as(1);
select is(tests.house() -> 'guestNotes' -> 0 ->> 'note', 'No peanuts', 'the host does');
select is(public.claim_house_need(tests.need('Ice'), false) -> 'house' -> 'needs' -> 0 -> 'claimedBy', 'null'::jsonb, 'the host can hand one back');
select is(jsonb_array_length(public.remove_house_need(tests.need('Chairs')) -> 'house' -> 'needs'), 1, 'and remove one');

-- The keys
select is(tests.names(public.set_cohost(tests.e(), tests.uid(4), true) -> 'house' -> 'cohosts'), 'Dan', 'the host shares the keys');
select public.set_cohost(tests.e(), tests.uid(4), true);
select is(tests.told(4, 'cohost'), 1, 'and Dan hears once');
select tests.act_as(4);
select is(public.get_event(tests.e()) ->> 'hosting', 'true', 'Dan hosts too');
select throws_ok($$ select public.set_cohost(tests.e(), tests.uid(3), true) $$, 'Only the host can do that.');
select is(tests.inbox('cohost'), 1, 'the alert is in Dan’s list');

-- Opening the door ---------------------------------------------------------------------------------------------------------
reset role;
update bubble_private.event_occurrences set starts_at = now() + interval '2 hours';
select tests.act_as(3);
select throws_ok($$ select public.arrive(tests.e()) $$, 'The door isn’t open.');
select throws_ok($$ select public.thank_host(tests.e()) $$, 'You can thank the host once it’s over.');
select tests.act_as(4);
select is(public.open_door(tests.e(), 'Coats upstairs') ->> 'phase', 'open', 'a co-host can open the door');
select is(tests.house() -> 'words' ->> 'text', 'Coats upstairs', 'with a few words');
select public.open_door(tests.e(), 'Again');
select is(tests.house() -> 'words' ->> 'text', 'Coats upstairs', 'opening an open door changes nothing');
select is(array[tests.told(1, 'door_open'), tests.told(3, 'door_open'), tests.told(5, 'door_open')], array[1, 1, 0], 'everyone coming hears it once');
select throws_ok($$ select public.arrive(tests.e()) $$, 'You’re the host. You’re already inside.');
select tests.act_as(3);
select is(tests.inbox('door_open'), 1, 'the open door is in Cara’s list');
select is(tests.names(public.arrive(tests.e()) -> 'house' -> 'inside'), 'Cara', 'Cara is here');
select public.arrive(tests.e());
select tests.act_as(5);
select is(public.arrive(tests.e()) ->> 'myResponse', 'yes', 'turning up counts as a yes');
select is(array[tests.told(1, 'arrived'), tests.told(4, 'arrived')], array[2, 2], 'both hosts hear about each guest once');
select is(tests.names(public.arrive(tests.e(), false) -> 'house' -> 'inside'), 'Cara', 'a mistaken tap can be undone');
select tests.act_as(1);
select is(tests.inbox('arrived'), 1, 'and its alert goes away');

-- Last call -------------------------------------------------------------------------------------------------------------------
select is(public.last_call(tests.e()) ->> 'phase', 'over', 'the host calls it a night');
select is(jsonb_array_length(public.list_upcoming_plans() -> 'items'), 0, 'it leaves upcoming plans');
select is(jsonb_array_length(public.list_events(tests.b(), 'past') -> 'items'), 1, 'and joins the past');
select throws_ok($$ select public.say_to_guests(tests.e(), 'x') $$, 'This get-together is over.');
select throws_ok($$ select public.add_house_need(tests.e(), 'x', tests.req(9)) $$, 'This get-together is over.');
select throws_ok($$ select public.thank_host(tests.e()) $$, 'Only the guests can thank the host.');
select is(public.open_door(tests.e()) ->> 'phase', 'open', 'a door closed by mistake opens again');
select is(tests.told(3, 'door_open'), 1, 'without telling everyone twice');
select public.last_call(tests.e());
select tests.act_as(3);
select throws_ok($$ select public.arrive(tests.e()) $$, 'The door isn’t open.');
select is(tests.inbox('door_open'), 0, 'the open door leaves the list');
select is(public.thank_host(tests.e(), ' Best night ') -> 'house' -> 'thanks' -> 0 ->> 'note', 'Best night', 'a guest thanks the host');
select public.thank_host(tests.e(), 'Best night ever');
select is(jsonb_array_length(tests.house() -> 'thanks'), 1, 'once each');
select tests.act_as(2);
select throws_ok($$ select public.thank_host(tests.e()) $$, 'Only the guests can thank the host.');
select is(public.list_hosted() ->> 'nights', '0', 'Bob hosted nothing');
select tests.act_as(1);
select is(tests.told(1, 'thanks'), 1, 'the host hears about it once');
select is(public.list_hosted() - 'items', '{"nights": 1, "thanks": 1}'::jsonb, 'and it stays on their page');
select is(public.list_hosted() -> 'items' -> 0 ->> 'guests', '1', 'with who came');
reset role;
insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(1), tests.uid(3));
select tests.act_as(1);
select is(tests.house() -> 'thanks', '[]'::jsonb, 'blocking someone hides their note');
reset role;
delete from bubble_private.blocks;

-- Time does the rest ----------------------------------------------------------------------------------------------------------
delete from bubble_private.event_occurrences;
select tests.plan(now() - interval '1 hour');
select tests.act_as(1);
select is(tests.phase(), 'planned', 'a night that has started waits for its host');
select public.open_door(tests.e());
reset role;
update bubble_private.event_doors set opened_at = now() - interval '5 hours';
select is(bubble_private.event_phase(tests.e()), 'open', 'an open door outlasts the plan');
update bubble_private.event_doors set opened_at = now() - interval '7 hours';
update bubble_private.event_occurrences set starts_at = now() - interval '7 hours';
select is(bubble_private.event_phase(tests.e()), 'over', 'but not forever');
select tests.act_as(1);
select throws_ok($$ select public.open_door(tests.e()) $$, 'This get-together is over.');
reset role;
insert into bubble_private.event_arrivals values (tests.e(), tests.uid(3));
update bubble_private.event_occurrences set starts_at = now() + interval '7 days';
select is(bubble_private.event_phase(tests.e()), 'planned', 'moving it to another day closes the door');
select is((select count(*)::int from bubble_private.event_arrivals), 0, 'and nobody is inside');
update bubble_private.event_occurrences set status = 'cancelled';
select is(bubble_private.event_phase(tests.e()), null, 'a cancelled night has no door');
select tests.act_as(1);
select is(tests.house(), 'null'::jsonb, 'and no house');
select throws_ok($$ select public.say_to_guests(tests.e(), 'x') $$, 'Choose a confirmed event that is not cancelled.');

-- Introductions with a reason ----------------------------------------------------------------------------------------------------
reset role;
insert into bubble_private.bubbles (id, name, created_by) values ('b0000000-0000-4000-8000-000000000002', 'Work', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role) values ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(6), 'member');
select tests.act_as(1);
select is((select string_agg((c ->> 'displayName') || case when (c ->> 'together')::boolean then '*' else '' end, ',')
  from jsonb_array_elements(public.list_introduction_candidates(tests.uid(3))) c), 'Fay,Bob*,Dan*,Eve*',
  'strangers come first, then people who share a bubble');
select throws_ok($$ select public.introduce(tests.uid(3), tests.uid(6), repeat('x', 141)) $$, 'Use up to 140 characters to say why.');
select public.introduce(tests.uid(3), tests.uid(6), ' You both  collect bad films ');
select tests.act_as(3);
select is(public.list_introductions() -> 0 ->> 'why', 'You both collect bad films', 'the reason comes with it');
select is(tests.inbox('introduction'), 1, 'and an alert');
select public.respond_to_introduction((public.list_introductions() -> 0 ->> 'id')::uuid, true);
select is(tests.inbox('introduction'), 0, 'which goes once it’s answered');
select tests.act_as(1);
select is(tests.told(1, 'matched'), 0, 'one yes tells the introducer nothing');
select tests.act_as(6);
select public.respond_to_introduction((public.list_introductions() -> 0 ->> 'id')::uuid, true);
select is(public.get_dm(tests.uid(3)) -> 'thread' -> 'introduction' ->> 'why', 'You both collect bad films', 'it opens their conversation');
select is(public.get_dm(tests.uid(3)) -> 'thread' -> 'introduction' -> 'by' ->> 'displayName', 'Ana', 'with who said it');
select public.send_dm(tests.uid(3), 'Name your worst', gen_random_uuid());
select tests.act_as(3);
select is(tests.inbox('connected'), 1, 'the person who was waiting hears');
select is(public.get_dm(tests.uid(6)) -> 'thread' -> 'introduction' ->> 'why', 'You both collect bad films', 'and it stays once they are talking');
select tests.act_as(1);
select is(tests.inbox('matched'), 1, 'the introducer hears it worked');
select is(public.introduce(tests.uid(3), tests.uid(4), 'Sit together') ->> 'status', 'pending', 'people who share a bubble can be introduced');
select tests.act_as(4);
select is(jsonb_array_length(public.list_introductions()), 1, 'and both are asked');
select public.respond_to_introduction((public.list_introductions() -> 0 ->> 'id')::uuid, false);
select tests.act_as(1);
select is(tests.inbox('matched'), 1, 'a no is never mentioned');
select * from finish();
rollback;
