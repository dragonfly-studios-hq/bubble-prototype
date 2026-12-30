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
create function tests.today_question(gid uuid) returns text language sql security definer as
  $$ select question from bubble_private.game_questions where game_id = gid and day = current_date $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Ana hosts, 2 Ben is a member
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'ben')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Ben')) v(n, name);

select tests.act_as(1);
select public.create_bubble('Fifth Floor', 'the gang', tests.req(1));
reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Fifth Floor';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role) values ((select id from made), tests.uid(2), 'member');
create temp table g (name text primary key, id uuid);
grant all on g to authenticated;

select tests.act_as(1);
insert into g select 'quiz', (public.create_game((select id from made), 'question', 'Quiz', 'Movies', null, null, current_date, 1, current_date, tests.req(2)) ->> 'id')::uuid;
insert into g select 'run', (public.create_game((select id from made), 'checkin', 'Run', null, 'Did you run?', 'km', current_date, 1, current_date, tests.req(3)) ->> 'id')::uuid;
select throws_ilike($$select public.game_ai_brief(tests.uid(1), (select id from g where name = 'quiz'))$$, '%permission denied%', 'a signed-in person cannot call the writer''s calls');
reset role;

select is(public.game_ai_brief(tests.uid(1), (select id from g where name = 'quiz')) ->> 'theme', 'Movies', 'the brief names the theme');
select is((public.game_ai_brief(tests.uid(1), (select id from g where name = 'quiz')) ->> 'room')::int, 60, 'and how much room there is');
select throws_ilike($$select public.game_ai_brief(tests.uid(2), (select id from g where name = 'quiz'))$$, '%Game not found%', 'only an admin can ask for one');
select throws_ilike($$select public.game_ai_brief(tests.uid(1), (select id from g where name = 'run'))$$, '%no more questions%', 'a check-in takes no questions');

select is(public.queue_ai_questions(tests.uid(1), (select id from g where name = 'quiz'), '[
  {"question": "Who directed Jaws?", "options": ["Lucas", "Spielberg", "Scott"], "answer": 1},
  {"question": "Too few answers", "options": ["Only one"], "answer": 0},
  {"question": "Answer out of range", "options": ["a", "b"], "answer": 2},
  {"question": "Same answers twice", "options": ["a", "A"], "answer": 0},
  {"question": "A fraction", "options": ["a", "b"], "answer": 0.5},
  {"question": "Not text", "options": ["a", 3], "answer": 0},
  {"question": "", "options": ["a", "b"], "answer": 0},
  {"question": "Which film has a shark?", "options": ["Jaws", "Up"], "answer": 0}
]'::jsonb), 2, 'only the questions that pass every check are added');
select is(public.queue_ai_questions(tests.uid(1), (select id from g where name = 'quiz'), '[{"question": "who directed jaws?", "options": ["a", "b"], "answer": 0}]'::jsonb),
  0, 'the same question is not added twice');
select is(public.queue_ai_questions(tests.uid(1), (select id from g where name = 'quiz'), '{"not": "a list"}'::jsonb), 0, 'a reply that is not a list adds nothing');
select throws_ilike($$select public.queue_ai_questions(tests.uid(2), (select id from g where name = 'quiz'), '[]'::jsonb)$$, '%Game not found%', 'a member cannot add them');
select is((public.game_ai_brief(tests.uid(1), (select id from g where name = 'quiz')) ->> 'room')::int, 58, 'they use up room');
select ok((public.game_ai_brief(tests.uid(1), (select id from g where name = 'quiz')) -> 'avoid') ? 'Who directed Jaws?', 'and are listed so they are not asked again');

-- The host's own question goes first even though it was written after the AI's.
select tests.act_as(1);
select public.queue_question((select id from g where name = 'quiz'), 'Host question?', array['x', 'y'], 0);
select public.get_round((select id from g where name = 'quiz'), current_date);
reset role;
select is(tests.today_question((select id from g where name = 'quiz')), 'Host question?', 'the host''s question is today''s, ahead of the AI''s');

select * from finish();
rollback;
