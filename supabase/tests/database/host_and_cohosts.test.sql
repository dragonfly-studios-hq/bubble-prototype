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
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.host_of(b uuid) returns uuid language sql security definer as
  $$ select host_id from bubble_private.bubbles where id = b $$;
create function tests.role_of(b uuid, u uuid) returns text language sql security definer as
  $$ select role from bubble_private.members where bubble_id = b and user_id = u $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, email_confirmed_at) values
  (tests.uid(1), 'ana@example.test', now()), (tests.uid(2), 'ben@example.test', now()), (tests.uid(3), 'cy@example.test', now()),
  (tests.uid(4), 'di@example.test', now()), (tests.uid(5), 'eli@example.test', now());
insert into bubble_private.profiles (user_id, display_name) values
  (tests.uid(1), 'Ana'), (tests.uid(2), 'Ben'), (tests.uid(3), 'Cy'), (tests.uid(4), 'Di'), (tests.uid(5), 'Eli');

select tests.act_as(1);
select public.create_bubble('Fifth Floor', 'the gang', tests.req(1));

reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Fifth Floor';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values
  ((select id from made), tests.uid(2), 'member', now() - interval '3 days'),
  ((select id from made), tests.uid(3), 'member', now() - interval '2 days'),
  ((select id from made), tests.uid(4), 'member', now() - interval '1 day'),
  ((select id from made), tests.uid(5), 'member', now());

select is((select host_id from bubble_private.bubbles where id = (select id from made)), tests.uid(1), 'the creator is the host');

select tests.act_as(2);
select is((public.get_account() -> 'bubbles' -> 0 ->> 'hostId')::uuid, tests.uid(1), 'members can see who the host is');
select is((select m ->> 'host' from jsonb_array_elements(public.get_account() -> 'bubbles' -> 0 -> 'members') m where m ->> 'displayName' = 'Ana'), 'true', 'the host is marked');
select is((select count(*)::int from jsonb_array_elements(public.get_account() -> 'bubbles' -> 0 -> 'members') m where m ->> 'host' = 'true'), 1, 'only one member is the host');

-- Co-hosts: the host plus two ------------------------------------------------------------------------
select tests.act_as(1);
select lives_ok($$select public.set_member_role((select id from made), tests.uid(2), 'admin')$$, 'the host makes a co-host');
select lives_ok($$select public.set_member_role((select id from made), tests.uid(3), 'admin')$$, 'the host makes a second co-host');
select throws_ilike($$select public.set_member_role((select id from made), tests.uid(4), 'admin')$$, '%at most three admins%', 'a third co-host is refused');
select throws_ilike($$select public.set_member_role((select id from made), tests.uid(1), 'member')$$, '%host keeps their role%', 'the host cannot demote themselves');

-- What a co-host cannot do ----------------------------------------------------------------------------
select tests.act_as(2);
select throws_ilike($$select public.set_member_role((select id from made), tests.uid(3), 'member')$$, '%Only the host can demote%', 'a co-host cannot demote a co-host');
select throws_ilike($$select public.remove_member((select id from made), tests.uid(3))$$, '%Only the host can remove a co-host%', 'a co-host cannot remove a co-host');
select throws_ilike($$select public.remove_member((select id from made), tests.uid(1))$$, '%host can’t be removed%', 'nobody can remove the host');
select throws_ilike($$select public.close_bubble((select id from made))$$, '%Only the host can close%', 'a co-host cannot close the bubble');
select throws_ilike($$select public.transfer_host((select id from made), tests.uid(4))$$, '%Only the host can hand%', 'a co-host cannot hand the bubble over');
select lives_ok($$select public.remove_member((select id from made), tests.uid(5))$$, 'a co-host can remove an ordinary member');
select lives_ok($$select public.update_bubble_details((select id from made), 'Fifth Floor', 'edited by a co-host', 'chill')$$, 'a co-host has the host’s other powers');

-- The host demotes a co-host -----------------------------------------------------------------------------
select tests.act_as(1);
select lives_ok($$select public.set_member_role((select id from made), tests.uid(3), 'member')$$, 'the host demotes a co-host');
select lives_ok($$select public.remove_member((select id from made), tests.uid(2))$$, 'the host removes a co-host');
select lives_ok($$select public.set_member_role((select id from made), tests.uid(3), 'admin')$$, 'a co-host can be added again');

-- Handing over -----------------------------------------------------------------------------------------------
select lives_ok($$select public.transfer_host((select id from made), tests.uid(3))$$, 'the host hands the bubble to a co-host');
select is(tests.host_of((select id from made)), tests.uid(3), 'they are now the host');
select is(tests.role_of((select id from made), tests.uid(1)), 'admin', 'the old host stays on as a co-host');
select throws_ilike($$select public.close_bubble((select id from made))$$, '%Only the host can close%', 'the old host can no longer close it');

select tests.act_as(3);
select throws_ilike($$select public.transfer_host((select id from made), tests.uid(3))$$, '%already the host%', 'you cannot hand it to yourself');
select throws_ilike($$select public.transfer_host((select id from made), tests.uid(5))$$, '%not an active member%', 'it must go to a member');
select lives_ok($$select public.set_member_role((select id from made), tests.uid(4), 'admin')$$, 'the new host adds a co-host');
select throws_ilike($$select public.transfer_host((select id from made), tests.uid(2))$$, '%not an active member%', 'a removed person cannot take it');

-- Leaving ------------------------------------------------------------------------------------------------------
select lives_ok($$select public.leave_bubble((select id from made))$$, 'the host can leave without naming anyone when a co-host is there');
select is(tests.host_of((select id from made)), tests.uid(4), 'the co-host who has been here longest becomes host');

select tests.act_as(4);
select lives_ok($$select public.close_bubble((select id from made))$$, 'the new host closes the bubble');

select * from finish();
rollback;
