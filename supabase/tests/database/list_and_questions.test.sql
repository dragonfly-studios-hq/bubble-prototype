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
create function tests.item(t text) returns jsonb language sql stable as $$
  select e from jsonb_array_elements(public.get_list(tests.b())) e where e ->> 'title' = t $$;
create function tests.item_id(t text) returns uuid language sql stable as $$ select (tests.item(t) ->> 'id')::uuid $$;
create function tests.pick(w text, l text) returns void language sql as $$ select public.pick_list_item(tests.item_id(w), tests.item_id(l)) $$;
create function tests.order_of(c text) returns text language sql stable as $$
  select string_agg(e ->> 'title', ',' order by (e ->> 'rank')::int) from jsonb_array_elements(public.get_list(tests.b())) e
  where e ->> 'category' = c and e ->> 'rank' is not null $$;
create function tests.game() returns uuid language sql immutable as $$ select 'c0000000-0000-4000-8000-000000000001'::uuid $$;
create function tests.round() returns jsonb language sql as $$ select public.get_round(tests.game(), current_date) $$;
create function tests.q() returns jsonb language sql as $$ select nullif(tests.round() -> 'question', 'null'::jsonb) $$;
create function tests.answer(q uuid, k text) returns jsonb language sql as $$ select public.answer_game_question(q, k, current_date) -> 'question' $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice hosts Supper with 2 Bob and 3 Cara. 4 Dan is outside. 5 Eve is alone in another bubble.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Alone', tests.uid(5));
insert into bubble_private.members (bubble_id, user_id, role) values (tests.b(), tests.uid(1), 'admin'),
  (tests.b(), tests.uid(2), 'member'), (tests.b(), tests.uid(3), 'member'), ('b0000000-0000-4000-8000-000000000002', tests.uid(5), 'admin');

-- Adding to the List ------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.get_list(tests.b()), '[]'::jsonb, 'a new List is empty');
select is(public.add_list_item(tests.b(), 'food', '  Mott   Street ', tests.req(1)) ->> 'title', 'Mott Street', 'names are tidied');
select is(public.add_list_item(tests.b(), 'food', 'Mott Street', tests.req(1)) ->> 'title', 'Mott Street', 'a retry returns the original');
select is(jsonb_array_length(public.get_list(tests.b())), 1, 'and adds it once');
select throws_ok($$ select public.add_list_item(tests.b(), 'food', 'mott street', tests.req(2)) $$, 'That’s already on the List.');
select lives_ok($$ select public.add_list_item(tests.b(), 'places', 'Mott Street', tests.req(3)) $$, 'the same name can be in another ranking');
select throws_ok($$ select public.add_list_item(tests.b(), 'food', '  ', tests.req(4)) $$, 'Use 1–80 characters for the name.');
select throws_ok($$ select public.add_list_item(tests.b(), 'tacos', 'Al pastor', tests.req(4)) $$, 'Choose where it belongs.');
select public.remove_list_item((select (e ->> 'id')::uuid from jsonb_array_elements(public.get_list(tests.b())) e where e ->> 'category' = 'places'));
select public.add_list_item(tests.b(), 'food', t, gen_random_uuid()) from unnest(array['Joe', 'Lucali']) t;
select public.add_list_item(tests.b(), 'watch', 'Heat', gen_random_uuid());
select tests.act_as(2);
select public.add_list_item(tests.b(), 'food', 'Bob Diner', gen_random_uuid());
select is(tests.item('Bob Diner') -> 'rank', 'null'::jsonb, 'nothing has a rank before it is compared');
select tests.act_as(4);
select throws_ok($$ select public.get_list(tests.b()) $$, 'Bubble not found.');
select throws_ok($$ select public.add_list_item(tests.b(), 'food', 'x', tests.req(5)) $$, 'Bubble not found.');
select throws_ok($$ select public.next_list_pair(tests.b(), 'food') $$, 'Bubble not found.');
select is(has_function_privilege('anon', 'public.get_list(uuid)', 'execute'), false, 'signed-out people have no List');
select throws_ok($$ select * from bubble_private.list_items $$, '42501');

-- Picking and ranking -------------------------------------------------------------------------------------------------
select tests.act_as(1);
select tests.pick('Mott Street', 'Joe');
select is(tests.order_of('food'), 'Mott Street,Joe', 'one pick ranks two things');
select tests.pick('Joe', 'Mott Street');
select is(tests.order_of('food'), 'Joe,Mott Street', 'picking again replaces your pick');
select is((tests.item('Joe') ->> 'picks')::int, 1, 'and doesn’t count twice');
select throws_ok($$ select tests.pick('Joe', 'Heat') $$, 'Choose between two things from the same ranking.');
select throws_ok($$ select tests.pick('Joe', 'Joe') $$, 'Choose between two things from the same ranking.');
select tests.pick('Mott Street', 'Joe');
select tests.pick('Lucali', 'Mott Street');
select is(tests.order_of('food'), 'Lucali,Mott Street,Joe', 'beating the best goes to the top');
select tests.act_as(2);
select tests.pick('Bob Diner', 'Joe');
select is(tests.order_of('food'), 'Lucali,Bob Diner,Mott Street,Joe', 'beating something strong counts for more than beating the last thing');
select is((tests.item('Mott Street') ->> 'wins')::int, 1, 'wins are counted');

-- What to compare next
select is(public.next_list_pair(tests.b(), 'watch'), null, 'one thing has nothing to compare with');
select isnt(public.next_list_pair(tests.b(), 'food'), null, 'Bob has pairs left');
select is(public.next_list_pair(tests.b(), 'food', tests.item_id('Bob Diner')) -> 'a' ->> 'title', 'Bob Diner', 'one side can be fixed');
select isnt(public.next_list_pair(tests.b(), 'food', tests.item_id('Bob Diner')) -> 'b' ->> 'title', 'Joe', 'a pair you picked from is not asked again');
select is(public.next_list_pair(tests.b(), 'food', tests.item_id('Bob Diner'), array[tests.item_id('Lucali'), tests.item_id('Mott Street')]), null, 'skipped things stay away');
select tests.act_as(4);
select throws_ok(format('select public.pick_list_item(%L, %L)', gen_random_uuid(), gen_random_uuid()), 'That’s no longer available on the List.');

-- Blocks hide what somebody added, and ranks close the gap
select tests.act_as(3);
reset role;
insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(3), tests.uid(1));
select tests.act_as(3);
select is(tests.order_of('food'), 'Bob Diner', 'only what Bob added is left');
select is((tests.item('Bob Diner') ->> 'rank')::int, 1, 'and it is first');
reset role;
delete from bubble_private.blocks;

-- Removing
select tests.act_as(2);
select throws_ok($$ select public.remove_list_item(tests.item_id('Lucali')) $$, 'Only a bubble admin or whoever added it can take it off.');
select tests.act_as(1);
select lives_ok($$ select public.remove_list_item(tests.item_id('Bob Diner')) $$, 'a host can take anything off');
select is((tests.item('Joe') ->> 'picks')::int, 1, 'its picks go too');
reset role;
select is((select round(score::numeric, 3) from bubble_private.list_items where title = 'Heat'), 1.000, 'other rankings are untouched');

-- Recommendations join the List
select tests.act_as(2);
select public.create_post(p_bubble => tests.b(), p_kind => 'activity', p_body => '', p_request => tests.req(20), p_activity_type => 'ate', p_title => 'Spicy Village', p_rating => 5::smallint);
select is(tests.item('Spicy Village') ->> 'category', 'food', 'a recommendation is listed');
select isnt(tests.item('Spicy Village') ->> 'postId', null, 'and points at its post');
select public.create_post(p_bubble => tests.b(), p_kind => 'activity', p_body => '', p_request => tests.req(21), p_activity_type => 'watched', p_title => 'Cats', p_rating => null);
select is(tests.item('Cats'), null, 'something only shared is not');
select lives_ok($$ select public.create_post(p_bubble => tests.b(), p_kind => 'activity', p_body => '', p_request => tests.req(22), p_activity_type => 'ate', p_title => 'spicy village', p_rating => 3::smallint) $$, 'recommending it again is fine');

-- The question of the day, in a game ------------------------------------------------------------------------------------
reset role;
insert into bubble_private.games (id, bubble_id, kind, title, starts_on, weeks, ends_on, created_by) values
  (tests.game(), tests.b(), 'question', 'Question of the day', current_date - 7, 4, current_date + 20, tests.uid(1)),
  ('c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'question', 'Alone', current_date, 1, current_date + 6, tests.uid(5));
select is(bubble_private.game_waiting('c0000000-0000-4000-8000-000000000002', tests.uid(5)), false, 'someone alone is not reminded');
select tests.act_as(5);
select is(public.get_round('c0000000-0000-4000-8000-000000000002', current_date) -> 'question', 'null'::jsonb, 'nobody to ask in a bubble of one');
select tests.act_as(4);
select throws_ok($$ select tests.round() $$, 'Game not found.');

-- Put a known question on today.
reset role;
insert into bubble_private.questions (id, bubble_id, game_id, day, kind, prompt, bank_id)
  values (tests.req(50), tests.b(), tests.game(), current_date, 'who', 'Who would you call at 3am?', 1);
select tests.act_as(1);
select is(tests.q() ->> 'prompt', 'Who would you call at 3am?', 'the day’s question is the same for everyone');
select is(jsonb_array_length(tests.q() -> 'options'), 3, 'members are the choices');
select is(tests.q() -> 'answers', 'null'::jsonb, 'answers are hidden');
select throws_ok($$ select tests.answer(tests.req(50), tests.uid(4)::text) $$, 'Choose someone in this bubble.');
select throws_ok($$ select tests.answer(tests.req(50), 'a') $$, 'Choose someone in this bubble.');
select is(jsonb_array_length(tests.answer(tests.req(50), tests.uid(2)::text) -> 'answers'), 1, 'answering shows them');
select is(tests.answer(tests.req(50), tests.uid(3)::text) ->> 'mine', tests.uid(2)::text, 'the first answer stands');
select tests.act_as(3);
select is((tests.q() ->> 'answered')::int, 1, 'others see how many have answered');
select is(tests.q() -> 'answers', 'null'::jsonb, 'but not what they said');
select tests.act_as(4);
select throws_ok($$ select tests.answer(tests.req(50), tests.uid(1)::text) $$, 'Question not found.');

-- The next day
reset role;
update bubble_private.questions set day = day - 1 where id = tests.req(50);
update bubble_private.members set joined_at = now() - interval '30 days' where user_id <> tests.uid(2);
select tests.act_as(3);
select throws_ok($$ select tests.answer(tests.req(50), tests.uid(1)::text) $$, 'Choose today’s question. This one has closed.');
select is(jsonb_array_length(tests.round() -> 'past' -> 0 -> 'answers'), 1, 'once it closes everyone sees the answers');
select tests.act_as(1);
select is(tests.round() -> 'game' ->> 'myPoints', '1', 'an answer is a point');
select is(tests.round() ->> 'streak', '1', 'yesterday’s answer keeps the streak going');
select is(tests.round() -> 'game' ->> 'playedToday', 'false', 'today is still to play');
select tests.act_as(3);

-- Members' own questions go first
select is((public.write_question(tests.b(), 'either', ' Pineapple? ', tests.req(30), 'Yes', 'No') ->> 'ahead')::int, 0, 'nothing is ahead of it');
select is((public.write_question(tests.b(), 'either', 'Pineapple?', tests.req(30), 'Yes', 'No') ->> 'ahead')::int, 0, 'a retry writes it once');
select throws_ok($$ select public.write_question(tests.b(), 'either', 'Same?', tests.req(31), 'Yes', 'yes ') $$, 'Choose two different answers.');
select throws_ok($$ select public.write_question(tests.b(), 'either', 'Empty?', tests.req(31), 'Yes', '') $$, 'Use 1–80 characters for each choice.');
select throws_ok($$ select public.write_question(tests.b(), 'who', '', tests.req(31)) $$, 'Use 1–120 characters for the question.');
select throws_ok($$ select public.write_question(tests.b(), 'list', 'x', tests.req(31)) $$, 'Choose how people answer.');
reset role;
delete from bubble_private.questions where day = current_date;
select tests.act_as(3);
select is(tests.q() ->> 'prompt', 'Pineapple?', 'it becomes the next question');
select is(tests.q() -> 'author' ->> 'displayName', 'Cara', 'and says who asked');
select throws_ok(format('select tests.answer(%L, %L)', tests.q() ->> 'id', 'c'), 'Choose one of the two.');
select is(tests.answer((tests.q() ->> 'id')::uuid, 'b') ->> 'mine', 'b', 'two choices are answered a or b');

-- Blocks
reset role;
insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(1), tests.uid(3));
select tests.act_as(1);
select is(tests.q(), null, 'a question by someone you blocked is not shown');
select is(jsonb_array_length((tests.round() -> 'past') -> 0 -> 'options'), 2, 'nor are they a choice');
reset role;
delete from bubble_private.blocks;

-- Taking one back
select tests.act_as(2);
select throws_ok(format('select public.remove_question(%L)', tests.q() ->> 'id'), 'Only a bubble admin or whoever wrote it can remove a question.');
select tests.act_as(1);
select lives_ok(format('select public.remove_question(%L)', tests.q() ->> 'id'), 'a host can');
select isnt(tests.q() ->> 'prompt', 'Pineapple?', 'another takes its place');
select is(tests.q() ->> 'id', tests.q() ->> 'id', 'looking again keeps the same one');

-- One from the List counts as a pick
reset role;
delete from bubble_private.questions where day = current_date;
insert into bubble_private.questions (id, bubble_id, game_id, day, kind, prompt, option_a, option_b, item_a, item_b)
  select tests.req(60), tests.b(), tests.game(), current_date, 'list', 'You can only keep one.', a.title, b.title, a.id, b.id
  from bubble_private.list_items a, bubble_private.list_items b where a.title = 'Joe' and b.title = 'Lucali';
select tests.act_as(3);
select tests.answer(tests.req(60), 'a');
select is((tests.item('Joe') ->> 'wins')::int, 1, 'keeping it is a win on the List');
select tests.act_as(1);
select public.remove_list_item(tests.item_id('Lucali'));
select is(tests.q() -> 'options' -> 1 ->> 'label', 'Lucali', 'the question survives the thing being taken off');
select lives_ok($$ select tests.answer(tests.req(60), 'b') $$, 'and can still be answered');

-- Making questions: every kind of day
reset role;
create function tests.make(d int) returns text language plpgsql as $$
declare k text; qid uuid := bubble_private.question_for(tests.game(), date '2020-01-01' + d);
begin
  select q.kind into k from bubble_private.questions q where q.id = qid;
  return k;
end $$;
select ok(bool_and(tests.make(d) is not null), 'there is always one to ask, long after the app’s own run out') from generate_series(1, 60) d;
select ok((select count(distinct bank_id) from bubble_private.questions where bubble_id = tests.b() and bank_id is not null)
  >= least(50, (select count(*) from bubble_private.questions where bubble_id = tests.b() and bank_id is not null)) - 1, 'none repeats before the others have been asked');
delete from bubble_private.members where bubble_id = tests.b() and user_id = tests.uid(3);
delete from bubble_private.questions;
select isnt(tests.make(1), 'who', 'two people are never asked about a friend');

insert into bubble_private.games (id, bubble_id, kind, title, starts_on, weeks, ends_on, created_by)
  values ('c0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000002', 'question', 'Made by Alice', current_date, 1, current_date + 6, tests.uid(1));
-- Deleting an account takes its picks and answers, and ranks are worked out again
delete from auth.users where id = tests.uid(1);
select is((select count(*)::int from bubble_private.games where title = 'Made by Alice'), 1, 'a game outlives the account of whoever started it');
select is((select count(*)::int from bubble_private.list_picks where user_id = tests.uid(1)), 0, 'picks go with the account');

select * from finish();
rollback;
