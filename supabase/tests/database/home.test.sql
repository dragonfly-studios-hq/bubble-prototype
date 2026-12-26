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
-- The kinds of a member's actions, in the order Home shows them.
create function tests.kinds(lim int default 5) returns text language sql stable as
  $$ select coalesce(string_agg(a ->> 'kind', ',' order by o), '') from jsonb_array_elements(public.get_home(lim) -> 'actions') with ordinality t(a, o) $$;
create function tests.pins() returns text language sql stable as
  $$ select coalesce(string_agg(p ->> 'name', ',' order by o), '') from jsonb_array_elements(public.get_home() -> 'pins') with ordinality t(p, o) $$;
create function tests.val(q text) returns jsonb language plpgsql security definer as $$
declare r jsonb;
begin execute 'select to_jsonb(x) from (' || q || ') t(x)' into r; return r; end $$;
create function tests.opt(ev uuid, k text, pos int) returns uuid language sql security definer as
  $$ select o.id from bubble_private.poll_options o join bubble_private.polls p on p.id = o.poll_id
     where p.occurrence_id = ev and p.kind = k and o.position = pos $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (member), 3 Cara (alone in her own bubble), 4 Dan (member, removed later), 5 Erin (invited)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now()
  from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'erin')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Erin')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Elsewhere', tests.uid(3)),
  ('b0000000-0000-4000-8000-000000000003', 'Hiking', tests.uid(1));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001'), ('other', 'b0000000-0000-4000-8000-000000000002'),
  ('hiking', 'b0000000-0000-4000-8000-000000000003');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member'),
  (tests.get('bubble'), tests.uid(4), 'member'), (tests.get('other'), tests.uid(3), 'admin'),
  (tests.get('hiking'), tests.uid(1), 'admin');

-- A first-time creator is asked to invite people ------------------------------------------------------------
select tests.act_as(3);
select is(tests.kinds(), 'invite', 'a bubble with only its creator suggests inviting people');
select is(public.get_home() -> 'actions' -> 0 ->> 'bubbleName', 'Elsewhere', 'the invite action names the bubble');
select is(public.get_home() -> 'actionCount', '1'::jsonb, 'the number of actions is reported');
select tests.act_as(1);
select is(tests.kinds(), 'invite', 'a creator with a second bubble that has nobody else gets one invite action');
reset role;
insert into bubble_private.members (bubble_id, user_id, role) values (tests.get('hiking'), tests.uid(2), 'member');
select tests.act_as(3);
select public.create_invite(tests.get('other'), 'erin@example.test');
select is(tests.kinds(), '', 'a pending invitation settles the invite suggestion');

-- Invitations -------------------------------------------------------------------------------------------------
select tests.act_as(5);
select is(tests.kinds(), 'invitation', 'an invited person sees the invitation');
select is(public.get_home() -> 'actions' -> 0 ->> 'bubbleName', 'Elsewhere', 'the invitation names the bubble');
select is(public.get_home() -> 'actions' -> 0 ->> 'invitedBy', 'Cara', 'the invitation names who sent it');
select tests.act_as(2);
select is(tests.kinds(), '', 'other people do not see it');

-- Poll prompts (RSVPs are answered from Upcoming plans, so they are not prompted for) ---------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'e1', (public.create_event(tests.get('bubble'), 'Pizza night', 'in_person', 'UTC', '19:30',
  array[current_date + 10], tests.req(1), '', 'Bob''s place', null, 90, null, null, array['Thai', 'Pizza']))->>'id';
insert into tests.kv select 'e2', (public.create_event(tests.get('bubble'), 'Games night', 'in_person', 'UTC', '19:30',
  array[current_date + 12, current_date + 13], tests.req(2), '', 'Bob''s place', p_poll_closes => now() + interval '5 days'))->>'id';
select tests.act_as(1);
select is(tests.kinds(), 'poll,poll', 'a dated gathering asks only for a vote, never for an RSVP, and an undated one for a date vote');
select is(public.get_home() -> 'actions' -> 1 ->> 'pollKind', 'date', 'the undated gathering asks for a date vote');
select is(public.get_home() -> 'actions' -> 1 -> 'dueAt', 'null'::jsonb, 'a date vote has no deadline');
select is(public.get_home() -> 'actions' -> 0 ->> 'id', tests.get('e1')::text, 'the prompt carries the gathering to open');
select is(tests.kinds(1), 'poll', 'a section is cut at the limit');
select is(public.get_home(1) -> 'actionCount', '2'::jsonb, 'the count still covers every action');
select tests.act_as(4);
select is(tests.kinds(), 'poll,poll', 'every member is asked');

select tests.act_as(1);
select public.set_rsvp(tests.get('e1'), 'maybe');
select is(tests.kinds(), 'poll,poll', 'answering an RSVP changes nothing here');
select public.vote(tests.opt(tests.get('e1'), 'choice', 0), true);
select is(tests.kinds(), 'poll', 'voting on the choice poll clears its prompt');
select public.vote(tests.opt(tests.get('e2'), 'date', 0), true);
select is(tests.kinds(), '', 'voting for any date clears the date prompt');

-- Referrals go to admins ----------------------------------------------------------------------------------------
select tests.act_as(2);
select public.refer(tests.get('bubble'), 'frank@example.test');
select is(tests.kinds(), 'poll,poll', 'the referring member sees no referral action');
select tests.act_as(1);
select is(tests.kinds(), 'referral', 'an admin is asked to review a referral');
select is(public.get_home() -> 'actions' -> 0 -> 'count', '1'::jsonb, 'the referral action counts what is waiting');

-- Cancelled gatherings and removed members drop out ---------------------------------------------------------------
select tests.act_as(2);
select public.cancel_event(tests.get('e2'), 1, false);
select tests.act_as(4);
select is(tests.kinds(), 'poll', 'a cancelled gathering stops asking for a vote');
reset role;
update bubble_private.members set status = 'removed' where bubble_id = tests.get('bubble') and user_id = tests.uid(4);
select tests.act_as(4);
select is(public.get_home(), jsonb_build_object('actions', '[]'::jsonb, 'actionCount', 0, 'pins', '[]'::jsonb,
  'unreadMessages', 0, 'recent', '[]'::jsonb, 'events', '[]'::jsonb), 'a removed member sees nothing of the bubble');

-- Upcoming events ---------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(jsonb_array_length(public.get_home() -> 'events'), 1, 'only confirmed upcoming gatherings are listed');
select is(public.get_home() -> 'events' -> 0 ->> 'title', 'Pizza night', 'the next gathering is shown');
select is(public.get_home() -> 'events' -> 0 ->> 'localTime', '19:30', 'with its own local time');
select tests.act_as(3);
select is(public.get_home() -> 'events', '[]'::jsonb, 'gatherings of other bubbles stay private');
select tests.act_as(2);
select public.cancel_event(tests.get('e1'), 1, false);
select tests.act_as(1);
select is(public.get_home() -> 'events', '[]'::jsonb, 'a cancelled gathering disappears');

-- Recent conversations ----------------------------------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'p1', (public.create_post(tests.get('bubble'), 'update', 'First post', tests.req(10)))->>'id';
select pg_sleep(0.01);
select tests.act_as(2);
insert into tests.kv select 'p2', (public.create_post(tests.get('bubble'), 'update', 'Second post', tests.req(11)))->>'id';
select tests.act_as(1);
select is(public.get_home() -> 'recent' -> 0 -> 'post' ->> 'id', tests.get('p2')::text, 'the newest thread comes first');
select is(public.get_home() -> 'recent' -> 0 ->> 'source', 'bubble', 'threads are labelled by where they came from');
select is(public.get_home() -> 'recent' -> 0 ->> 'bubbleName', 'Brunch', 'and name their bubble');
select pg_sleep(0.01);
select public.add_reply(tests.get('p1'), null, 'A late reply', tests.req(12));
select is(public.get_home() -> 'recent' -> 0 -> 'post' ->> 'id', tests.get('p1')::text, 'a new reply brings its thread back to the top');
select is(public.get_home(1) -> 'recent' -> 0 -> 'post' ->> 'replyCount', '1', 'and the thread says how many replies it has');
select is(jsonb_array_length(public.get_home(1) -> 'recent'), 1, 'recent threads are cut at the limit');
select tests.act_as(3);
select is(public.get_home() -> 'recent', '[]'::jsonb, 'other bubbles’ threads stay private');
select tests.act_as(2);
select public.delete_post(tests.get('p2'));
select is((select count(*)::int from jsonb_array_elements(public.get_home() -> 'recent') r where coalesce(r -> 'post' ->> 'kind', '') <> 'plan'), 1, 'a deleted post leaves Home');

-- Pins --------------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(tests.pins(), '', 'nothing is pinned at first');
select public.set_pin(tests.get('bubble'), true);
select public.set_pin(tests.get('hiking'), true);
select is(tests.pins(), 'Brunch,Hiking', 'new pins go to the end');
select is(public.set_pin(tests.get('hiking'), true) -> 1 ->> 'name', 'Hiking', 'pinning twice changes nothing');
select is(tests.pins(), 'Brunch,Hiking', 'and does not duplicate it');
select is(jsonb_array_length(public.reorder_pins(array[tests.get('hiking'), tests.get('bubble')])), 2, 'a new order is saved');
select is(tests.pins(), 'Hiking,Brunch', 'in the order chosen');
select throws_ilike($$select public.reorder_pins(array[tests.get('hiking')])$$, 'Your pins changed%', 'a list that misses a pin is refused');
select throws_ilike($$select public.reorder_pins(array[tests.get('hiking'), tests.get('hiking')])$$, 'Your pins changed%', 'a list with a repeat is refused');
select throws_ilike($$select public.reorder_pins(array[tests.get('hiking'), tests.get('other')])$$, 'Your pins changed%', 'a list with someone else’s bubble is refused');
select throws_ilike($$select public.set_pin(tests.get('other'), true)$$, 'Bubble not found.', 'only bubbles you belong to can be pinned');
select tests.act_as(2);
select is(tests.pins(), '', 'pins are personal');
select tests.act_as(1);
select public.set_pin(tests.get('hiking'), false);
select is(tests.pins(), 'Brunch', 'unpinning removes it');
select is(tests.val($$select position from bubble_private.pins where user_id = tests.uid(1)$$), '0'::jsonb, 'and closes the gap');
reset role;
update bubble_private.members set status = 'left' where bubble_id = tests.get('bubble') and user_id = tests.uid(1);
select tests.act_as(1);
select is(tests.pins(), '', 'a bubble you left is no longer pinned');
select public.set_pin(tests.get('hiking'), true);
select is(tests.val($$select count(*) from bubble_private.pins where user_id = tests.uid(1)$$), '1'::jsonb, 'stale pins are swept on the next change');
reset role;
insert into bubble_private.bubbles (id, name, created_by)
  select ('b0000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'Extra ' || n, tests.uid(1) from generate_series(1, 6) n;
insert into bubble_private.members (bubble_id, user_id, role)
  select ('b0000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, tests.uid(1), 'admin' from generate_series(1, 6) n;
select tests.act_as(1);
select public.set_pin(('b0000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, true) from generate_series(1, 5) n;
select throws_ilike($$select public.set_pin('b0000000-0000-4000-8000-000000000106', true)$$, 'You can pin up to 6%', 'at most six bubbles can be pinned');

-- Access --------------------------------------------------------------------------------------------------------------
reset role;
set local role anon;
select throws_ilike($$select public.get_home()$$, 'permission denied%', 'signed-out callers cannot read Home');
select throws_ilike($$select public.set_pin('b0000000-0000-4000-8000-000000000001', true)$$, 'permission denied%', 'or pin');
select tests.act_as(1);
select throws_ilike($$select * from bubble_private.pins$$, '%', 'pins are not readable directly');
select throws_ilike($$select bubble_private.pins_json(tests.uid(1))$$, '%', 'helpers are not callable by clients');

select * from finish();
rollback;
