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
-- The id of the pending introduction between two people.
create function tests.intro(a int, b int) returns uuid language sql security definer as
  $$ select id from bubble_private.introductions where status = 'pending'
     and user_a = least(tests.uid(a), tests.uid(b)) and user_b = greatest(tests.uid(a), tests.uid(b)) $$;
-- The newest introduction between two people, whatever its state.
create function tests.latest(a int, b int) returns uuid language sql security definer as
  $$ select id from bubble_private.introductions
     where user_a = least(tests.uid(a), tests.uid(b)) and user_b = greatest(tests.uid(a), tests.uid(b))
     order by created_at desc, id desc limit 1 $$;
create function tests.intro_count(a int, b int) returns int language sql security definer as
  $$ select count(*)::int from bubble_private.introductions
     where user_a = least(tests.uid(a), tests.uid(b)) and user_b = greatest(tests.uid(a), tests.uid(b)) $$;
create function tests.pending_for(n int) returns int language sql as
  $$ select jsonb_array_length(public.list_introductions()) $$;
create function tests.edge_count() returns int language sql security definer as
  $$ select count(*)::int from bubble_private.connections $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice knows everyone: Bob (Brunch), Cara (Hiking), Dan (Chess). Bob, Cara and Dan share nothing with each other.
-- 5 Erin is alone in her own bubble.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now()
  from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'erin')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Erin')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Hiking', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000003', 'Chess', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000004', 'Solo', tests.uid(5));
insert into bubble_private.members (bubble_id, user_id, role) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000002', tests.uid(3), 'member'),
  ('b0000000-0000-4000-8000-000000000003', tests.uid(1), 'admin'), ('b0000000-0000-4000-8000-000000000003', tests.uid(4), 'member'),
  ('b0000000-0000-4000-8000-000000000004', tests.uid(5), 'admin');

-- Before an introduction ------------------------------------------------------------------------------------
select tests.act_as(2);
select throws_ilike($$select public.get_dm(tests.uid(3))$$, 'Person not found%', 'strangers cannot open a conversation');
select throws_ilike($$select public.send_dm(tests.uid(3), 'Hi', tests.req(1))$$, '%can''t send messages%', 'or message each other');
select is(jsonb_array_length(public.list_contacts()), 1, 'Bob’s contacts are only Alice');
select is(public.get_dm(tests.uid(1)) -> 'thread' ->> 'introduced', 'false', 'a shared-bubble connection is not an introduction');

-- Who can be introduced --------------------------------------------------------------------------------------
select tests.act_as(1);
select is((select string_agg(c ->> 'displayName', ',' order by c ->> 'displayName')
  from jsonb_array_elements(public.list_introduction_candidates(tests.uid(2))) c), 'Cara,Dan',
  'from a conversation with Bob, Cara and Dan can be offered');
select throws_ilike($$select public.list_introduction_candidates(tests.uid(5))$$, 'Person not found%',
  'candidates are only offered for someone you are connected to');
select throws_ilike($$select public.introduce(tests.uid(1), tests.uid(2))$$, 'Choose two other people%', 'you cannot introduce yourself');
select throws_ilike($$select public.introduce(tests.uid(2), tests.uid(2))$$, 'Choose two other people%', 'or one person to themselves');
select tests.act_as(5);
select throws_ilike($$select public.introduce(tests.uid(2), tests.uid(3))$$, '%connected with%', 'you can only introduce people you know');

-- Introducing -------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.introduce(tests.uid(2), tests.uid(3)) ->> 'status', 'pending', 'Alice introduces Bob and Cara');
select is(public.introduce(tests.uid(3), tests.uid(2)) ->> 'id', tests.intro(2, 3)::text, 'asking again returns the same introduction');
select is(tests.intro_count(2, 3), 1, 'and creates no duplicate');
select is(tests.pending_for(1), 0, 'the introducer has nothing to answer');
select is((select string_agg(c ->> 'displayName', ',') from jsonb_array_elements(public.list_introduction_candidates(tests.uid(2))) c),
  'Dan', 'Cara is no longer offered while an introduction to Bob waits');

select tests.act_as(2);
select is(tests.pending_for(2), 1, 'Bob has one introduction to answer');
select is(public.list_introductions() -> 0 -> 'introducedBy' ->> 'displayName', 'Alice', 'it says who introduced you');
select is(public.list_introductions() -> 0 -> 'person' ->> 'displayName', 'Cara', 'and who you would meet');
select tests.act_as(3);
select is(public.list_introductions() -> 0 -> 'person' ->> 'displayName', 'Bob', 'Cara sees Bob');

-- Only participants answer ------------------------------------------------------------------------------------
select tests.act_as(1);
select throws_ilike(format($$select public.respond_to_introduction(%L, true)$$, tests.intro(2, 3)), '%no longer available%',
  'the introducer cannot answer for them');
select tests.act_as(5);
select throws_ilike(format($$select public.respond_to_introduction(%L, true)$$, tests.intro(2, 3)), '%no longer available%',
  'neither can an outsider');

-- Both must accept ---------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.respond_to_introduction(tests.intro(2, 3), true), jsonb_build_object('id', tests.intro(2, 3), 'status', 'pending', 'connected', false), 'one yes is not enough, and says so');
select is(public.respond_to_introduction(tests.intro(2, 3), true) ->> 'connected', 'false', 'and repeating it changes nothing');
select is(tests.pending_for(2), 0, 'Bob no longer sees it as waiting for him');
select throws_ilike($$select public.get_dm(tests.uid(3))$$, 'Person not found%', 'they are not connected yet');
select tests.act_as(3);
select is(public.respond_to_introduction(tests.intro(2, 3), true) ->> 'connected', 'true', 'the second yes connects them');
select is(tests.edge_count(), 1, 'one connection is stored');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'canSend', 'true', 'Cara can now message Bob');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'introduced', 'true', 'the conversation knows it came from an introduction');
select is(public.send_dm(tests.uid(2), 'Hi Bob, Alice says hello', tests.req(1)) -> 'message' ->> 'seq', '1', 'and the message goes through');
select is(public.list_contacts() -> 0 ->> 'displayName', 'Alice', 'Cara’s contacts include Alice');
select is((select string_agg(c ->> 'displayName' || ':' || (c -> 'bubbles')::text, ',' order by c ->> 'displayName')
  from jsonb_array_elements(public.list_contacts()) c), 'Alice:["Hiking"],Bob:[]',
  'an introduced contact has no shared bubbles');
select tests.act_as(2);
select is(public.get_dm(tests.uid(3)) -> 'thread' ->> 'canSend', 'true', 'Bob can message Cara too');

select tests.act_as(1);
select throws_ilike($$select public.introduce(tests.uid(2), tests.uid(3))$$, '%already connected%', 'connected people cannot be introduced again');

-- Declining ---------------------------------------------------------------------------------------------------
select is(public.introduce(tests.uid(2), tests.uid(4)) ->> 'status', 'pending', 'Alice introduces Bob and Dan');
select tests.act_as(4);
select is(public.respond_to_introduction(tests.intro(2, 4), false) ->> 'status', 'declined', 'Dan says no');
select is(tests.pending_for(4), 0, 'it leaves Dan’s list');
select tests.act_as(2);
select is(tests.pending_for(2), 0, 'and Bob’s, without saying who declined');
select throws_ilike($$select public.get_dm(tests.uid(4))$$, 'Person not found%', 'they are not connected');
select tests.act_as(1);
select is(public.introduce(tests.uid(2), tests.uid(4)) ->> 'status', 'pending', 'asking again looks the same to Alice');
select is(tests.intro_count(2, 4), 1, 'but nothing new was created after a recent no');
select tests.act_as(4);
select throws_ilike(format($$select public.respond_to_introduction(%L, true)$$, tests.latest(2, 4)), '%no longer available%',
  'a declined introduction cannot be accepted later');

-- Expiry ------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.introduce(tests.uid(3), tests.uid(4)) ->> 'status', 'pending', 'Alice introduces Cara and Dan');
reset role;
update bubble_private.introductions set expires_at = now() - interval '1 minute' where status = 'pending';
select tests.act_as(3);
select is(tests.pending_for(3), 0, 'an expired introduction is not offered');
select throws_ilike(format($$select public.respond_to_introduction(%L, true)$$, tests.latest(3, 4)), '%no longer available%', 'and cannot be answered');
select tests.act_as(1);
select is(public.introduce(tests.uid(3), tests.uid(4)) ->> 'status', 'pending', 'it can be offered again');
select is(tests.intro_count(3, 4), 2, 'as a fresh introduction, keeping the expired one');

-- Blocking and removing -----------------------------------------------------------------------------------------
select tests.act_as(3);
select is(public.set_block(tests.uid(2), true) ->> 'blockedByMe', 'true', 'Cara blocks Bob');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'canSend', 'false', 'a block ends messaging despite the connection');
select is(public.set_block(tests.uid(2), false) ->> 'blockedByMe', 'false', 'and unblocking restores it');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'canSend', 'true', 'messaging works again');

select is(public.remove_connection(tests.uid(2)) ->> 'stillConnected', 'false', 'Cara removes the connection');
select is(tests.edge_count(), 0, 'it is gone for both of them');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'canSend', 'false', 'they can no longer message');
select is(jsonb_array_length(public.get_dm(tests.uid(2)) -> 'messages'), 1, 'but the history stays readable');
select is(public.get_dm(tests.uid(2)) -> 'thread' ->> 'introduced', 'false', 'and the conversation no longer offers removal');
select throws_ilike($$select public.remove_connection(tests.uid(2))$$, 'Connection not found%', 'removing twice fails');
select throws_ilike($$select public.remove_connection(tests.uid(1))$$, 'Connection not found%', 'a bubble connection cannot be removed');
select tests.act_as(2);
select is(public.get_dm(tests.uid(3)) -> 'thread' ->> 'canSend', 'false', 'Bob cannot message Cara either');

-- Removal keeps a connection that also comes from a shared bubble ----------------------------------------------------
reset role;
insert into bubble_private.members (bubble_id, user_id, role) values ('b0000000-0000-4000-8000-000000000001', tests.uid(3), 'member');
insert into bubble_private.connections (user_a, user_b, introduced_by)
  values (least(tests.uid(2), tests.uid(3)), greatest(tests.uid(2), tests.uid(3)), tests.uid(1));
select tests.act_as(2);
select is(public.remove_connection(tests.uid(3)) ->> 'stillConnected', 'true', 'removing an introduction keeps a shared-bubble connection');
select is(public.get_dm(tests.uid(3)) -> 'thread' ->> 'canSend', 'true', 'so they can still message');

-- The introducer cap ---------------------------------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, email_confirmed_at)
  select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'pal' || n || '@example.test', now() from generate_series(1, 12) n;
insert into bubble_private.profiles (user_id, display_name)
  select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Pal ' || n from generate_series(1, 12) n;
insert into bubble_private.members (bubble_id, user_id, role)
  select 'b0000000-0000-4000-8000-000000000001', ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'member'
  from generate_series(1, 12) n;
insert into bubble_private.introductions (introducer_id, user_a, user_b)
  select tests.uid(1), least(x, y), greatest(x, y)
  from (select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid x,
               ('10000000-0000-4000-8000-0000000000' || lpad((n + 1)::text, 2, '0'))::uuid y from generate_series(1, 10) n) p;
select tests.act_as(1);
select throws_ilike($$select public.introduce('10000000-0000-4000-8000-000000000011'::uuid, tests.uid(4))$$,
  'You have too many pending introductions%', 'ten waiting introductions is the limit');

-- Account deletion removes introductions and connections ---------------------------------------------------------
reset role;
insert into bubble_private.connections (user_a, user_b, introduced_by)
  values (tests.uid(4), tests.uid(5), tests.uid(1));
delete from auth.users where id = tests.uid(1);
select is((select count(*)::int from bubble_private.introductions where introducer_id = tests.uid(1)), 0,
  'deleting the introducer removes their introductions');
select is((select introduced_by from bubble_private.connections where user_a = tests.uid(4) and user_b = tests.uid(5)), null,
  'but a made connection stays');

select * from finish();
rollback;
