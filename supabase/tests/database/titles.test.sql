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
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.at(w int) returns timestamptz language sql stable security definer as $$ select bubble_private.sunday_at(tests.b(), w) $$;
create function tests.told(n int, k text) returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications where user_id = tests.uid(n) and kind = k $$;
create function tests.unread(n int) returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications where user_id = tests.uid(n) and kind = 'sunday' and read_at is null $$;
create function tests.held(w int) returns text language sql stable security definer as
  $$ select string_agg(h.key || ':' || p.display_name || ':' || h.n, ' ' order by h.key) from bubble_private.title_holders h
     join bubble_private.profiles p on p.user_id = h.user_id where h.bubble_id = tests.b() and h.week = w $$;
create function tests.title(k text) returns jsonb language sql as
  $$ select t from jsonb_array_elements(public.get_titles(tests.b()) -> 'titles') t where t ->> 'key' = k $$;
create function tests.move(k text) returns jsonb language sql as
  $$ select t from jsonb_array_elements(public.get_sunday(tests.b()) -> 'titles') t where t ->> 'key' = k $$;

-- 1 Ana, 2 Bob, who runs the bubble, 3 Cara and 4 Dan are members. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by, question_zone) values (tests.b(), 'Supper', tests.uid(2), 'UTC');
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(), tests.uid(n), case n when 2 then 'admin' else 'member' end, now() - interval '1 year' from generate_series(1, 4) n;

-- A night in some week: who hosted, who came through the door how many minutes after it opened, who said maybe.
create function tests.night(w int, host int, came int[], mins int default 1, maybes int[] default '{}') returns uuid language plpgsql as $$
declare e uuid := gen_random_uuid(); s timestamptz := tests.at(w - 1) + interval '1 minute';
begin
  insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, duration_minutes, status)
    values (e, tests.b(), tests.uid(host), 'Dinner', 'in_person', 'Home', 'UTC', (s at time zone 'UTC')::time(0), (s at time zone 'UTC')::date, s, 60, 'confirmed');
  insert into bubble_private.event_doors (occurrence_id, opened_at) values (e, s);
  insert into bubble_private.event_arrivals (occurrence_id, user_id, arrived_at) select e, tests.uid(n), s + make_interval(mins => mins) from unnest(came) n;
  insert into bubble_private.rsvps (occurrence_id, user_id, response) select e, tests.uid(n), 'maybe' from unnest(maybes) n;
  return e;
end $$;

-- The calendar -----------------------------------------------------------------------------------------------------------
select bubble_private.ensure_season(tests.b(), 'Europe/London');
select is((select question_zone from bubble_private.bubbles where id = tests.b()), 'UTC', 'a bubble keeps the time zone it has');
select is(bubble_private.weeks_done(tests.b()), 0, 'a season starts on the Sunday just gone');
select is(extract(dow from (select season_anchor from bubble_private.bubbles where id = tests.b()))::int, 0, 'which is a Sunday');
select is(to_char(tests.at(0) at time zone 'UTC', 'HH24:MI'), '19:00', 'at seven');
update bubble_private.bubbles set question_zone = 'America/New_York' where id = tests.b();
select is(to_char(bubble_private.sunday_at(tests.b(), 20) at time zone 'America/New_York', 'HH24:MI'), '19:00', 'seven stays seven when the clocks change');

-- From here on "Sunday" is whichever day makes the latest results less than a day old, so the tests pass on any day.
alter table bubble_private.bubbles drop constraint bubbles_season_anchor_check;
update bubble_private.bubbles set question_zone = 'UTC', season_anchor = ((now() at time zone 'UTC') - interval '19 hours')::date - 14 where id = tests.b();
select is(bubble_private.weeks_done(tests.b()), 2, 'two weeks have gone by');

-- What counts -------------------------------------------------------------------------------------------------------------
select tests.night(1, 1, '{3}');
select tests.night(1, 1, '{}', 1, '{4}');
select is((select count(*)::int from bubble_private.gatherings(tests.b(), tests.at(0), tests.at(1))), 1, 'a night nobody came to is not a gathering');
select tests.night(2, 1, '{3,4}', 30, '{4}');
select tests.night(2, 2, '{1,3}', 16);
select tests.night(2, 2, '{1,3}', 15);
-- Nobody tapped "I'm here", so the yeses count.
with e as (select tests.night(2, 3, '{}') id) insert into bubble_private.rsvps select e.id, tests.uid(4), 'yes' from e;
select set_config('tests.cancelled', tests.night(2, 4, '{1,2,3}')::text, true);
update bubble_private.event_occurrences set status = 'cancelled' where id = current_setting('tests.cancelled')::uuid;

create function tests.score(k text, who int) returns int language sql stable as
  $$ select coalesce((select n from bubble_private.title_scores(tests.b(), tests.at(0), tests.at(2)) s where s.key = k and s.user_id = tests.uid(who)), 0) $$;
select is(array[tests.score('host', 1), tests.score('host', 2), tests.score('host', 3), tests.score('host', 4)], array[2, 2, 1, 0], 'hosting counts when people came');
select is(array[tests.score('around', 1), tests.score('around', 2), tests.score('around', 3), tests.score('around', 4)], array[4, 2, 5, 2], 'being there counts, for hosts too');
select is(array[tests.score('late', 1), tests.score('late', 3), tests.score('late', 4)], array[1, 2, 1], 'a quarter of an hour is not late');
select is(tests.score('maybe', 4), 2, 'every maybe counts');

insert into bubble_private.list_items (id, bubble_id, category, title, added_by)
  select ('a0000000-0000-4000-8000-00000000000' || n)::uuid, tests.b(), 'food', 'Place ' || n, tests.uid(case when n = 1 then 1 else 2 end) from generate_series(1, 5) n;
insert into bubble_private.list_picks (user_id, low_id, high_id, winner_id, bubble_id, category, picked_at)
  select tests.uid(u), 'a0000000-0000-4000-8000-000000000001', ('a0000000-0000-4000-8000-00000000000' || n)::uuid, 'a0000000-0000-4000-8000-000000000001', tests.b(), 'food', tests.at(1) + interval '1 hour'
  from (values (3, 2), (3, 3), (4, 2), (1, 4)) v(u, n);
select is(tests.score('taste', 1), 3, 'picks by other people count, and your own don’t');

create function tests.ask(d date, votes int[]) returns void language plpgsql as $$
declare q uuid := gen_random_uuid();
begin
  insert into bubble_private.questions (id, bubble_id, day, kind, prompt, author_id) values (q, tests.b(), d, 'who', 'Who?', tests.uid(1));
  insert into bubble_private.question_answers (question_id, user_id, chosen_user) select q, tests.uid(i::int), tests.uid(v) from unnest(votes) with ordinality t(v, i);
end $$;
select tests.ask((tests.at(1) at time zone 'UTC')::date + 1, '{4,4,3,4}');
select tests.ask(bubble_private.question_day(tests.b()), '{3,3,3,3}');
select is(array[tests.score('talk', 4), tests.score('talk', 3)], array[2, 0], 'naming yourself doesn’t count, and today’s answers stay hidden');

-- Sunday --------------------------------------------------------------------------------------------------------------------
select tests.act_as(6);
select throws_ok($$ select public.get_titles(tests.b()) $$, 'Bubble not found.');
select throws_ok($$ select public.get_sunday(tests.b()) $$, 'Bubble not found.');
select throws_ok($$ select public.list_seasons(tests.b()) $$, 'Bubble not found.');
select is(public.list_sundays(), '[]'::jsonb, 'someone outside gets no results');
select throws_ok($$ select * from bubble_private.title_holders $$, '42501');
select throws_ok($$ select bubble_private.settle_sundays() $$, '42501');
select is(has_function_privilege('anon', 'public.get_titles(uuid, text)', 'execute'), false, 'signed-out people see no titles');
reset role;

insert into bubble_private.device_tokens (token, user_id, platform) values ('phone-of-cara', tests.uid(3), 'ios');
select is(bubble_private.settle_sundays(), 1, 'results are worked out by themselves');
select is(bubble_private.settle_sundays(), 0, 'and only once');
select is(tests.held(1), 'host:Ana:1', 'week one: one night, one title');
select is(tests.held(2), 'around:Cara:5 host:Ana:2 late:Cara:2 maybe:Dan:2 talk:Dan:2 taste:Ana:3', 'week two: a tie stays with whoever held it');
select is(array[tests.told(1, 'sunday'), tests.told(3, 'sunday'), tests.told(6, 'sunday')], array[1, 1, 0], 'everyone hears once, about the latest week only');
select is((select count(*)::int from bubble_private.push_jobs where user_id = tests.uid(3)), 1, 'with one buzz');

select tests.act_as(3);
select is(jsonb_array_length(public.list_sundays()), 1, 'the results wait on Home');
select is(public.list_sundays() -> 0 ->> 'seen', 'false', 'not opened yet');
select is(array[tests.move('host') ->> 'moved', tests.move('around') ->> 'moved'], array['false', 'true'], 'says which titles moved');
select is(public.get_sunday(tests.b()) ->> 'gatherings', '4', 'and how often you got together');
select is(public.get_sunday(tests.b()) -> 'marks', '[true, true, null, null, null, null, null, null]'::jsonb, 'with a mark for each week');
select is(public.list_sundays(), '[]'::jsonb, 'opening them takes them off Home');
select is(tests.unread(3), 0, 'and clears the alert');
select tests.act_as(4);
select is(jsonb_array_length(public.list_sundays()), 1, 'but only for you');

-- The titles page -----------------------------------------------------------------------------------------------------------
select is(public.get_titles(tests.b()) -> 'season' ->> 'week', '3', 'the page says which week it is');
select is(public.get_titles(tests.b()) ->> 'last', '2', 'and that there are results to open');
select is(tests.title('host') -> 'holder' ->> 'displayName', 'Ana', 'the holder is the one from Sunday');
reset role;
-- Bob hosts again this week, and goes ahead.
with e as (select tests.night(3, 2, '{}') id) insert into bubble_private.rsvps select e.id, tests.uid(4), 'yes' from e;
update bubble_private.event_occurrences set starts_at = now() where starts_at > now();
select tests.act_as(4);
select is(tests.title('host') -> 'standings' -> 0 ->> 'displayName', 'Bob', 'standings are live');
select is(tests.title('host') -> 'holder' ->> 'displayName', 'Ana', 'while the title waits for Sunday');
select throws_ok($$ select public.set_title(tests.b(), 'host', 'Boss', true) $$, 'Only a bubble admin can change titles.');
select throws_ok($$ select public.pass_title(tests.b(), 'king', true) $$, 'Choose a title.');
select public.pass_title(tests.b(), 'maybe', true);
select is(tests.title('maybe') -> 'holder', 'null'::jsonb, 'you can hand a title back');
select is(tests.title('maybe') ->> 'passed', 'true', 'and the page remembers');
select is(tests.title('maybe') -> 'standings', '[]'::jsonb, 'you are out of the running too');
select public.pass_title(tests.b(), 'maybe', false);
select is(jsonb_array_length(tests.title('maybe') -> 'standings'), 1, 'until you change your mind');
select tests.act_as(2);
select throws_ok($$ select public.set_title(tests.b(), 'host', repeat('x', 25), true) $$, 'Use up to 24 characters for a title.');
select throws_ok($$ select public.set_title(tests.b(), 'king', 'x', true) $$, 'Choose a title.');
select public.set_title(tests.b(), 'host', '  The   Boss ', true);
select is(tests.title('host') ->> 'name', 'The Boss', 'hosts can rename a title');
select public.set_title(tests.b(), 'late', '', false);
select is(tests.title('late') ->> 'active', 'false', 'or drop it');
select is(tests.move('late'), null, 'which takes it out of the results');
reset role;

-- Losing one -----------------------------------------------------------------------------------------------------------------
update bubble_private.bubbles set season_anchor = season_anchor - 7 where id = tests.b();
update bubble_private.event_occurrences set starts_at = starts_at - interval '7 days';
update bubble_private.event_arrivals set arrived_at = arrived_at - interval '7 days';
update bubble_private.event_doors set opened_at = opened_at - interval '7 days';
update bubble_private.members set status = 'left' where user_id = tests.uid(3);
select tests.act_as(1);
select is(tests.move('host') -> 'holder' ->> 'displayName', 'Bob', 'Bob takes it on Sunday');
select is(tests.move('host') -> 'from' ->> 'displayName', 'Ana', 'from Ana');
select is(tests.move('around') -> 'holder' ->> 'displayName', 'Ana', 'someone who left holds nothing');
reset role;

-- A season --------------------------------------------------------------------------------------------------------------------
delete from bubble_private.sundays;
update bubble_private.bubbles set season_anchor = season_anchor - 35 where id = tests.b();
update bubble_private.event_occurrences set starts_at = starts_at - interval '35 days';
update bubble_private.event_arrivals set arrived_at = arrived_at - interval '35 days';
select is(bubble_private.weeks_done(tests.b()), 8, 'eight weeks have gone by');
insert into bubble_private.media_objects (bubble_id, owner_id, content_type, byte_size, state, created_at)
  values (tests.b(), tests.uid(1), 'image/jpeg', 10, 'ready', tests.at(3));
insert into bubble_private.attachments (media_id, occurrence_id, position)
  select m.id, (select id from bubble_private.event_occurrences where bubble_id = tests.b() limit 1), 0 from bubble_private.media_objects m;
select tests.act_as(1);
select is(public.get_titles(tests.b()) -> 'season', '{"week": 1, "marks": [null, null, null, null, null, null, null, null], "number": 2}'::jsonb, 'season two starts by itself');
select is(tests.title('host') -> 'holder', 'null'::jsonb, 'with every title up for grabs');
select is(public.get_sunday(tests.b()) ->> 'number', '8', 'the last results close the season');
select is(jsonb_array_length(public.list_seasons(tests.b())), 1, 'which leaves a page behind');
select is(public.list_seasons(tests.b()) -> 0 -> 'marks', '[true, true, true, false, false, false, false, false]'::jsonb, 'missed weeks stay blank');
select is(public.list_seasons(tests.b()) -> 0 ->> 'gatherings', '6', 'it counts the nights');
select is(public.list_seasons(tests.b()) -> 0 ->> 'photos', '1', 'and the photos');
select is(public.list_seasons(tests.b()) -> 0 -> 'titles' -> 0 -> 'holder' ->> 'displayName', 'Bob', 'and who ended up with what');
reset role;
-- A quiet bubble: results nobody needs to hear about.
delete from bubble_private.notifications;
delete from bubble_private.event_occurrences;
delete from bubble_private.sundays;
delete from bubble_private.list_picks;
delete from bubble_private.questions;
select is(bubble_private.settle_sundays(), 1, 'a quiet week is settled too');
select is((select count(*)::int from bubble_private.notifications), 0, 'without telling anyone');
select tests.act_as(1);
select is(public.list_sundays(), '[]'::jsonb, 'or putting anything on Home');
select is(public.list_seasons(tests.b()), '[]'::jsonb, 'and an empty season leaves no page');
select is(public.get_titles(tests.b()) -> 'last', 'null'::jsonb, 'with nothing to open');
reset role;

select * from finish();
rollback;
