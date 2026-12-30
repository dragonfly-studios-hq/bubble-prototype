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
-- Reminders at a given hour of the given day offset, in the bubble's own (UTC) day.
create function tests.remind(day_offset int, hour int) returns integer language sql security definer as
  $$ select bubble_private.send_game_reminders(((current_date + day_offset)::timestamp + make_interval(hours => hour)) at time zone 'UTC') $$;
create function tests.reminders(u int, g uuid) returns bigint language sql security definer as
  $$ select count(*) from bubble_private.notifications n where n.user_id = tests.uid(u) and n.kind = 'game' and n.detail = g::text $$;
create function tests.visible(u int, g uuid) returns boolean language sql security definer as
  $$ select bubble_private.notification_visible(n) from bubble_private.notifications n
     where n.user_id = tests.uid(u) and n.kind = 'game' and n.detail = g::text order by n.created_at limit 1 $$;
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
insert into bubble_private.members (bubble_id, user_id, role) values
  ((select id from made), tests.uid(2), 'member'), ((select id from made), tests.uid(3), 'member');
create temp table g (name text primary key, id uuid);
grant all on g to authenticated;

select tests.act_as(1);
insert into g select 'run', (public.create_game((select id from made), 'checkin', 'Run club', null, 'Did you run today?', 'km', current_date, 1, current_date, tests.req(2)) ->> 'id')::uuid;
insert into g select 'quiz', (public.create_game((select id from made), 'question', 'Quiz', 'Movies', null, null, current_date, 1, current_date, tests.req(3)) ->> 'id')::uuid;
reset role;

select is(tests.remind(0, 17), 0, 'nothing goes out before 6 in the evening');
select is(tests.remind(0, 19), 6, 'everyone gets one reminder per game in the evening');
select is(tests.remind(0, 20), 0, 'asking again the same evening sends nothing more');
select is(tests.reminders(3, (select id from g where name = 'run')), 1::bigint, 'Cy has one reminder for the check-in');

select tests.act_as(3);
select public.check_in((select id from g where name = 'run'), true, 5, current_date);
reset role;
select is(tests.visible(3, (select id from g where name = 'run')), false, 'playing before the push goes out cancels it');
select is(tests.visible(2, (select id from g where name = 'run')), true, 'someone who has not played still has theirs');
select is(tests.visible(3, (select id from g where name = 'quiz')), true, 'a different game is not affected');

select is(tests.remind(1, 19), 6, 'the next evening brings a fresh reminder');

select tests.act_as(1);
select public.end_game((select id from g where name = 'run'));
reset role;
select is(tests.remind(2, 19), 3, 'an ended game stops reminding');

select * from finish();
rollback;
