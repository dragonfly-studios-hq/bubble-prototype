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
create function tests.cards(b uuid, k text) returns bigint language sql security definer as
  $$ select count(*) from bubble_private.bubble_cards where bubble_id = b and kind = k $$;
create function tests.settle() returns integer language sql security definer as $$ select bubble_private.settle_due_games() $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Ana hosts, 2 Ben is a co-host, 3 Cy and 4 Di are members, 5 Eli is outside
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'ben'), (3, 'Cy'), (4, 'di'), (5, 'eli')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Ben'), (3, 'Cy'), (4, 'Di'), (5, 'Eli')) v(n, name);

select tests.act_as(1);
select public.create_bubble('Fifth Floor', 'the gang', tests.req(1));
reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Fifth Floor';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role) values
  ((select id from made), tests.uid(2), 'admin'), ((select id from made), tests.uid(3), 'member'), ((select id from made), tests.uid(4), 'member');
create temp table g (name text primary key, id uuid);
grant all on g to authenticated;
create temp table kv (k text primary key, v text);
grant all on kv to authenticated;

-- Making games -------------------------------------------------------------------------------------------------------
select tests.act_as(3);
select throws_ilike($$select public.create_game((select id from made), 'checkin', 'Run', 'Did you run?', 'km', current_date, 2, current_date, tests.req(1))$$,
  '%Only a bubble admin%', 'a member cannot make a game');
select tests.act_as(5);
select throws_ilike($$select public.list_games((select id from made), current_date)$$, '%not found%', 'an outsider sees no games');

select tests.act_as(1);
insert into g select 'run', (public.create_game((select id from made), 'checkin', 'Run club', 'Did you run today?', 'km', current_date, 2, current_date, tests.req(1)) ->> 'id')::uuid;
select is((select (public.list_games((select id from made), current_date) -> 0 ->> 'weeks')::int), 2, 'the host makes a two-week check-in');
select is(public.create_game((select id from made), 'checkin', 'Run club', 'Did you run today?', 'km', current_date, 2, current_date, tests.req(1)) ->> 'id', (select id::text from g where name = 'run'),
  'asking again with the same request makes no second game');
select throws_ilike($$select public.create_game((select id from made), 'question', 'Quiz', null, null, current_date, 3, current_date, tests.req(2))$$,
  '%1, 2 or 4 weeks%', 'three weeks is refused');
select throws_ilike($$select public.create_game((select id from made), 'question', 'Quiz', null, null, current_date - 1, 1, current_date, tests.req(2))$$,
  '%start in the next 60 days%', 'a start in the past is refused');
select throws_ilike($$select public.create_game((select id from made), 'question', 'Quiz', null, null, current_date, 1, current_date - 5, tests.req(2))$$,
  '%today’s date%', 'a wrong date from the phone is refused');
select throws_ilike($$select public.create_game((select id from made), 'checkin', 'Run', null, null, current_date, 1, current_date, tests.req(2))$$,
  '%activity%', 'a check-in needs something to do');

select tests.act_as(2);
insert into g select 'quiz', (public.create_game((select id from made), 'question', 'Movie night', null, null, current_date, 1, current_date, tests.req(3)) ->> 'id')::uuid;
select ok((select id from g where name = 'quiz') is not null, 'a co-host makes a question game');
select throws_ilike($$select public.create_game((select id from made), 'checkin', 'Third', 'Walk', null, current_date, 1, current_date, tests.req(4))$$,
  '%two games at a time%', 'a third game is refused');
select is(jsonb_array_length(public.list_games((select id from made), current_date)), 2, 'both show up');

-- Check-in and the streak --------------------------------------------------------------------------------------------
select tests.act_as(3);
select is(public.check_in((select id from g where name = 'run'), true, 5, current_date) -> 'game' ->> 'myPoints', '1', 'a check-in is a point');
select is(public.check_in((select id from g where name = 'run'), true, 6, current_date) -> 'checkin' ->> 'amount', '6.00', 'changing it the same day replaces it');
select is(public.check_in((select id from g where name = 'run'), true, null, current_date) -> 'game' ->> 'playedToday', 'true', 'it counts as played today');
reset role;
insert into bubble_private.game_checkins (game_id, user_id, day, done) values
  ((select id from g where name = 'run'), tests.uid(3), current_date - 1, true), ((select id from g where name = 'run'), tests.uid(3), current_date - 2, true),
  ((select id from g where name = 'run'), tests.uid(4), current_date - 1, false);
select tests.act_as(3);
select is(public.get_round((select id from g where name = 'run'), current_date) -> 'game' ->> 'myPoints', '4', 'three in a row is 3 points and a bonus');
select is(public.get_round((select id from g where name = 'run'), current_date) ->> 'streak', '3', 'the streak is three');
select throws_ilike($$select public.check_in((select id from g where name = 'run'), true, null, current_date + 5)$$, '%today’s date%', 'no check-in for a far-off day');
select throws_ilike($$select public.check_in((select id from g where name = 'quiz'), true, null, current_date)$$, '%no check-in%', 'a question game takes no check-in');
select tests.act_as(4);
select is(public.check_in((select id from g where name = 'run'), false, null, current_date) -> 'game' ->> 'myPoints', '0', 'a no is no point');
select is(public.get_leaderboard((select id from g where name = 'run'), current_date) -> 'rows' -> 0 ->> 'name', 'Cy', 'Cy leads');
select is(public.get_leaderboard((select id from g where name = 'run'), current_date) -> 'rows' -> 1 ->> 'rank', '2', 'the rest share second place');
select is(public.get_leaderboard((select id from g where name = 'run'), current_date) -> 'rows' -> 3 ->> 'rank', '2', 'ties share a rank');

-- Question of the day ------------------------------------------------------------------------------------------------
-- What is asked, and who sees what, is in list_and_questions.test.sql.
select tests.act_as(3);
insert into kv select 'round', public.get_round((select id from g where name = 'quiz'), current_date)::text;
select ok((select (v::jsonb) -> 'question' ->> 'prompt' from kv where k = 'round') is not null, 'there is a question today');
select is(public.answer_game_question((select (v::jsonb) -> 'question' ->> 'id' from kv where k = 'round')::uuid,
  (select (v::jsonb) -> 'question' -> 'options' -> 0 ->> 'key' from kv where k = 'round'), current_date) -> 'game' ->> 'myPoints', '1', 'answering is a point');
select is(public.answer_game_question((select (v::jsonb) -> 'question' ->> 'id' from kv where k = 'round')::uuid,
  (select (v::jsonb) -> 'question' -> 'options' -> 1 ->> 'key' from kv where k = 'round'), current_date) -> 'game' ->> 'myPoints', '1', 'once a day');
select isnt(public.get_round((select id from g where name = 'quiz'), current_date + 1) -> 'question' ->> 'id', (select (v::jsonb) -> 'question' ->> 'id' from kv where k = 'round'), 'tomorrow brings another');
select is(jsonb_array_length(public.get_round((select id from g where name = 'quiz'), current_date + 1) -> 'past'), 1, 'and today’s joins the ones before');
select is(public.get_leaderboard((select id from g where name = 'quiz'), current_date) -> 'rows' -> 0 ->> 'name', 'Cy', 'Cy leads');

-- Ending, deleting and settling -----------------------------------------------------------------------------------------
select tests.act_as(3);
select throws_ilike($$select public.end_game((select id from g where name = 'quiz'))$$, '%Only a bubble admin%', 'a member cannot end a game');
select throws_ilike($$select public.delete_game((select id from g where name = 'quiz'))$$, '%Only a bubble admin%', 'or delete one');
select tests.act_as(1);
select is(public.end_game((select id from g where name = 'quiz')) ->> 'state', 'complete', 'the host ends a game early');
select is(public.end_game((select id from g where name = 'run')) ->> 'endedEarly', 'true', 'and the other');
select throws_ilike($$select public.end_game((select id from g where name = 'run'))$$, '%already over%', 'twice is refused');
reset role;
select is(tests.cards((select id from made), 'winner'), 2::bigint, 'each finished game with a score posts a winner card');
select tests.act_as(4);
select is((select count(*) from jsonb_array_elements(public.list_bubble_cards((select id from made))) e where e ->> 'kind' = 'winner' and e ->> 'gameId' is not null), 2::bigint, 'the winner cards are on the front page, each opening its game');
select is(public.list_games((select id from made), current_date) -> 0 ->> 'state', 'complete', 'finished games stay in the list');
select is(public.get_leaderboard((select id from g where name = 'run'), current_date) -> 'rows' -> 0 ->> 'name', 'Cy', 'with their final board');

select tests.act_as(2);
select lives_ok($$select public.delete_game((select id from g where name = 'quiz'))$$, 'a co-host deletes a game');
select is(jsonb_array_length(public.list_games((select id from made), current_date)), 1, 'it is gone');

-- A finished game is settled on its own the day after it runs out.
reset role;
insert into bubble_private.games (id, bubble_id, kind, title, starts_on, weeks, ends_on, created_by)
  values ('50000000-0000-4000-8000-000000000001', (select id from made), 'question', 'Old quiz', current_date - 20, 1, current_date - 14, tests.uid(1));
insert into bubble_private.questions (id, bubble_id, game_id, day, kind, prompt, option_a, option_b)
  values ('51000000-0000-4000-8000-000000000001', (select id from made), '50000000-0000-4000-8000-000000000001', current_date - 15, 'either', 'Old?', 'a', 'b');
insert into bubble_private.question_answers (question_id, user_id, choice) values ('51000000-0000-4000-8000-000000000001', tests.uid(4), 'a');
select is(tests.settle(), 1, 'a game past its end is settled');
select is(tests.settle(), 0, 'once');
select is(tests.cards((select id from made), 'winner'), 3::bigint, 'with its winner card');

-- Someone who left is off the board.
update bubble_private.members set status = 'left' where bubble_id = (select id from made) and user_id = tests.uid(3);
select tests.act_as(1);
select is(jsonb_array_length(public.get_leaderboard((select id from g where name = 'run'), current_date) -> 'rows'), 3, 'a member who left is not on the board');

select * from finish();
rollback;
