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
create function tests.muted(n int, b uuid) returns boolean language sql security definer as
  $$ select bubble_private.is_muted(tests.uid(n), b) $$;
create function tests.exists_chat(m uuid) returns boolean language sql security definer as
  $$ select exists (select from bubble_private.chat_messages where id = m) $$;
create function tests.exists_post(p uuid) returns boolean language sql security definer as
  $$ select exists (select from bubble_private.posts where id = p) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Ana hosts, 2 Ben is a co-host, 3 Cy and 4 Di are members, 5 Eli is outside
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'ben'), (3, 'cy'), (4, 'di'), (5, 'eli')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Ben'), (3, 'Cy'), (4, 'Di'), (5, 'Eli')) v(n, name);

select tests.act_as(1);
select public.create_bubble('Fifth Floor', 'the gang', tests.req(1));
reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Fifth Floor';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role) values
  ((select id from made), tests.uid(2), 'admin'), ((select id from made), tests.uid(3), 'member'), ((select id from made), tests.uid(4), 'member');

-- Mute for a while ----------------------------------------------------------------------------------------
select tests.act_as(3);
select is(public.get_mute((select id from made)) ->> 'muted', 'false', 'nothing is muted to start with');
select lives_ok($$select public.mute_bubble((select id from made), 8)$$, 'mute for eight hours');
select is(public.get_mute((select id from made)) ->> 'muted', 'true', 'it is muted');
select ok((public.get_mute((select id from made)) ->> 'until')::timestamptz between now() + interval '7 hours 59 minutes' and now() + interval '8 hours 1 minute', 'until is about eight hours away');
select is(public.list_mutes(), jsonb_build_array((select id from made)), 'a timed mute is listed');
select ok(tests.muted(3, (select id from made)), 'no push goes out while it lasts');
select throws_ilike($$select public.mute_bubble((select id from made), 0)$$, '%1–720 hours%', 'zero hours is refused');
select throws_ilike($$select public.mute_bubble((select id from made), 721)$$, '%1–720 hours%', 'over thirty days is refused');
select lives_ok($$select public.mute_bubble((select id from made), null)$$, 'mute until turned back on');
select is(public.get_mute((select id from made)) -> 'until', 'null'::jsonb, 'that has no end');
select lives_ok($$select public.set_mute((select id from made), false)$$, 'unmute');
select is(public.get_mute((select id from made)) ->> 'muted', 'false', 'it is unmuted');
select lives_ok($$select public.mute_bubble((select id from made), 1)$$, 'mute for an hour');

reset role;
update bubble_private.mutes set until = now() - interval '1 minute' where user_id = tests.uid(3);
select tests.act_as(3);
select is(public.get_mute((select id from made)) ->> 'muted', 'false', 'a mute that has run out is over');
select is(public.list_mutes(), '[]'::jsonb, 'and is no longer listed');
select ok(not tests.muted(3, (select id from made)), 'and pushes go out again');

select tests.act_as(5);
select throws_ilike($$select public.mute_bubble((select id from made), 1)$$, '%Bubble not found%', 'an outsider cannot mute a bubble');

-- A host or co-host can delete what others wrote -------------------------------------------------------
select tests.act_as(3);
select public.create_post((select id from made), 'update', 'one', tests.req(11));
select public.create_post((select id from made), 'update', 'two', tests.req(12));
reset role;
create temp table said as select p.id as post_id from bubble_private.posts p where p.body = 'one';
create temp table said_too as select p.id as post_id from bubble_private.posts p where p.body = 'two';
insert into bubble_private.chat_messages (id, bubble_id, seq, sender_id, body)
  values ('00000000-0000-4000-8000-0000000000a1', (select id from made), 9001, tests.uid(3), 'hello'),
         ('00000000-0000-4000-8000-0000000000a2', (select id from made), 9002, tests.uid(3), 'hello again'),
         ('00000000-0000-4000-8000-0000000000a3', (select id from made), 9003, tests.uid(3), 'hi');
grant select on said, said_too to authenticated;

select tests.act_as(4);
select throws_ilike($$select public.delete_post((select post_id from said))$$, '%author or a bubble admin%', 'another member cannot delete a post');
select throws_ilike($$select public.delete_chat_message('00000000-0000-4000-8000-0000000000a1')$$, '%author or a bubble admin%', 'or a message');
select tests.act_as(2);
select lives_ok($$select public.delete_post((select post_id from said))$$, 'a co-host deletes a post');
select lives_ok($$select public.delete_chat_message('00000000-0000-4000-8000-0000000000a1')$$, 'and a message');
select tests.act_as(1);
select lives_ok($$select public.delete_post((select post_id from said_too))$$, 'the host deletes a post');
select lives_ok($$select public.delete_chat_message('00000000-0000-4000-8000-0000000000a2')$$, 'and a message');
select ok(not tests.exists_post((select post_id from said)) and not tests.exists_chat('00000000-0000-4000-8000-0000000000a1'), 'they are gone');

select * from finish();
rollback;
