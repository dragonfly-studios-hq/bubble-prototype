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
  $$ select ('40000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.visible(u int, a int) returns boolean language sql security definer as
  $$ select bubble_private.notification_visible(n) from bubble_private.notifications n
     where n.user_id = tests.uid(u) and n.actor_id = tests.uid(a) and n.kind = 'member_joined' order by n.created_at limit 1 $$;
create function tests.reports(k text) returns bigint language sql security definer as
  $$ select count(*) from bubble_private.reports where kind = k $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'ben'), (3, 'cy')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Ben'), (3, 'Cy')) v(n, name);

select tests.act_as(1);
select public.create_bubble('Fifth Floor', 'the gang', tests.req(1));
reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Fifth Floor';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role, joined_at) values
  ((select id from made), tests.uid(2), 'member', now() - interval '10 days');
update bubble_private.members set joined_at = now() - interval '40 days' where user_id = tests.uid(1);

-- When you connected: the later of the two of you joining, so you weren't connected before both were there.
select tests.act_as(1);
select is((public.get_person(tests.uid(2)) ->> 'connectedSince')::timestamptz::date, (now() - interval '10 days')::date,
  'connected from when the second of you joined');
select is(public.get_person(tests.uid(2)) -> 'mutedByMe', 'false'::jsonb, 'not muted at first');
select is(public.get_person(tests.uid(2)) ->> 'displayName', 'Ben', 'the rest of the page is still there');
select is(public.get_person(tests.uid(1)) -> 'connectedSince', 'null'::jsonb, 'no connection date on your own page');
select throws_ilike($$ select public.get_person(tests.uid(3)) $$, '%not found%', 'a stranger still has no page');

-- Muting only quiets someone.
reset role;
insert into bubble_private.notifications (user_id, kind, dedupe_key, bubble_id, actor_id)
  values (tests.uid(1), 'member_joined', 'joined-ben', (select id from made), tests.uid(2));
select is(tests.visible(1, 2), true, 'their notification shows');
select tests.act_as(1);
select is(public.set_person_mute(tests.uid(2), true) ->> 'mutedByMe', 'true', 'you can mute them');
select is(public.get_person(tests.uid(2)) -> 'mutedByMe', 'true'::jsonb, 'the page says so');
reset role;
select is(tests.visible(1, 2), false, 'their notifications stop showing');
select is((select count(*) from bubble_private.person_mutes where user_id = tests.uid(2)), 0::bigint, 'they have not muted you');
select tests.act_as(1);
select public.set_person_mute(tests.uid(2), true);
select throws_ilike($$ select count(*) from bubble_private.person_mutes $$, '%permission denied%', 'the table is closed to the app');
reset role;
select is((select count(*) from bubble_private.person_mutes), 1::bigint, 'muting twice keeps one mute');
select tests.act_as(1);
select public.set_person_mute(tests.uid(2), false);
reset role;
select is(tests.visible(1, 2), true, 'unmuting brings them back');
select tests.act_as(1);
select throws_ilike($$ select public.set_person_mute(tests.uid(1), true) $$, '%someone else%', 'not yourself');
select throws_ilike($$ select public.set_person_mute(tests.uid(3), true) $$, '%not found%', 'not a stranger');

-- Reporting a person goes to the operator's queue, once.
select is(public.report_person(tests.uid(2), 'spam', 'sends junk') ->> 'status', 'received', 'you can report them');
select public.report_person(tests.uid(2), 'spam', 'sends junk');
select is(tests.reports('person'), 1::bigint, 'reporting again changes nothing');
select throws_ilike($$ select public.report_person(tests.uid(2), 'rude') $$, '%reason%', 'a reason is needed');
select throws_ilike($$ select public.report_person(tests.uid(1), 'spam') $$, '%yourself%', 'not yourself');
select throws_ilike($$ select public.report_person(tests.uid(3), 'spam') $$, '%not found%', 'not a stranger');
select tests.act_as(2);
select throws_ilike($$ select public.report_person(tests.uid(1), 'spam', repeat('x', 501)) $$, '%500 characters%', 'detail is kept short');
reset role;
select is((select bubble_id from bubble_private.reports where kind = 'person'), null, 'it belongs to no bubble');
select is((select author_id from bubble_private.reports where kind = 'person'), tests.uid(2), 'and names the person');

-- A blocked person can't be muted or reported.
select tests.act_as(1);
select public.set_block(tests.uid(2), true);
select throws_ilike($$ select public.set_person_mute(tests.uid(2), true) $$, '%not found%', 'not after blocking');
select throws_ilike($$ select public.report_person(tests.uid(2), 'spam') $$, '%not found%', 'nor reported');

select * from finish();
rollback;
