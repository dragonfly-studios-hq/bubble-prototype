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
create function tests.front(path text) returns jsonb language sql as $$ select public.get_front(tests.b()) #> path::text[] $$;
create function tests.post(headline text) returns jsonb language sql as
  $$ select x from jsonb_array_elements(public.get_front(tests.b()) -> 'posts') x where x ->> 'title' = headline $$;
create function tests.opt(headline text, n int) returns uuid language sql security definer as
  $$ select o.id from bubble_private.post_poll_options o join bubble_private.posts p on p.id = o.post_id where p.headline = $1 and o.position = $2 $$;
create function tests.block(a int, b int) returns void language sql security definer as
  $$ insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(a), tests.uid(b)) $$;
create function tests.votes(headline text) returns jsonb language sql security definer as
  $$ select count(*)::int::text::jsonb from bubble_private.post_poll_votes v join bubble_private.posts p on p.id = v.post_id where p.headline = $1 $$;
create function tests.options(headline text) returns int language sql security definer as
  $$ select count(*)::int from bubble_private.post_poll_options o join bubble_private.posts p on p.id = o.post_id where p.headline = $1 $$;
create function tests.post_id(headline text) returns uuid language sql security definer as $$ select p.id from bubble_private.posts p where p.headline = $1 $$;
create function tests.replies_told(n int) returns int language sql security definer as
  $$ select count(*)::int from bubble_private.notifications where user_id = tests.uid(n) and kind = 'reply' $$;
create function tests.thing_id(t text) returns uuid language sql security definer as $$ select id from bubble_private.things where title = $1 $$;
create function tests.thing_count(t text) returns int language sql security definer as $$ select count(*)::int from bubble_private.things where lower(title) = lower($1) $$;
create function tests.score_count(t text) returns int language sql security definer as
  $$ select count(*)::int from bubble_private.thing_scores s join bubble_private.things x on x.id = s.thing_id where lower(x.title) = lower($1) $$;
create function tests.plain_replies(n int) returns int language sql security definer as
  $$ select count(*)::int from bubble_private.replies where author_id = tests.uid(n) $$;

-- 1 Ana, 2 Bob, 3 Cara are members. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role) select tests.b(), tests.uid(n), case n when 2 then 'admin' else 'member' end from generate_series(1, 3) n;

-- Flair
select tests.act_as(1);
select lives_ok($$ select public.post_to_front(tests.b(), 'Plain', '', tests.req(1)) $$);
select is(tests.post('Plain') -> 'flair', 'null'::jsonb, 'no flair by default');
select is(tests.post('Plain') -> 'poll', 'null'::jsonb, 'and no poll');
select lives_ok($$ select public.post_to_front(tests.b(), 'Flaired', '', tests.req(2), '{}', null, null, false, null, '[]', '{"sticker": "🔥", "cover": "sunset"}') $$);
select is(tests.post('Flaired') -> 'flair', '{"sticker": "🔥", "cover": "sunset"}'::jsonb, 'the flair comes back as given');
select is(public.post_to_front(tests.b(), 'Flaired', '', tests.req(2), '{}', null, null, false, null, '[]', '{"sticker": "🔥", "cover": "sunset"}')::text,
  (tests.post('Flaired') ->> 'id'), 'a retry is the same post');
select lives_ok($$ select public.post_to_front(tests.b(), 'Empty flair', '', tests.req(3), '{}', null, null, false, null, '[]', '{}') $$);
select is(tests.post('Empty flair') -> 'flair', 'null'::jsonb, 'an empty flair is no flair');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad', '', tests.req(4), '{}', null, null, false, null, '[]', '{"glitter": "yes"}') $$, 'Check the sticker and cover.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad', '', tests.req(4), '{}', null, null, false, null, '[]', '{"sticker": "12345678901234567"}') $$, 'Check the sticker and cover.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad', '', tests.req(4), '{}', null, null, false, null, '[]', '{"sticker": ""}') $$, 'Check the sticker and cover.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad', '', tests.req(4), '{}', null, null, false, null, '[]', '{"cover": "Not A Look"}') $$, 'Check the sticker and cover.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad', '', tests.req(4), '{}', null, null, false, null, '[]', '{"cover": 7}') $$, 'Check the sticker and cover.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad', '', tests.req(4), '{}', null, null, false, null, '[]', '["sunset"]') $$, 'Check the sticker and cover.');

-- Polls
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, '["Tacos"]') $$, 'Give the poll 2–6 choices.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, '["a","b","c","d","e","f","g"]') $$, 'Give the poll 2–6 choices.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, '["Tacos", "tacos"]') $$, 'Each choice should be different.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, '["Tacos", "  "]') $$, 'Use 1–60 characters for each choice.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, jsonb_build_array('Tacos', repeat('x', 61))) $$, 'Use 1–60 characters for each choice.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, '["Tacos", 5]') $$, 'Use 1–60 characters for each choice.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bad poll', '', tests.req(5), '{}', null, null, false, null, '[]', null, '{"a": 1}') $$, 'Give the poll 2–6 choices.');
select is(jsonb_array_length(tests.front('{posts}')), 3, 'nothing was posted by the bad ones');
select lives_ok($$ select public.post_to_front(tests.b(), 'Dinner?', '', tests.req(6), '{}', null, null, false, null, '[]', null, '["Tacos", " Pizza ", "Ramen"]') $$);
select is((select jsonb_agg(o -> 'text') from jsonb_array_elements(tests.post('Dinner?') #> '{poll,options}') o), '["Tacos", "Pizza", "Ramen"]'::jsonb, 'choices in the order given, trimmed');
select is((select jsonb_agg(o -> 'votes') from jsonb_array_elements(tests.post('Dinner?') #> '{poll,options}') o), '[[], [], []]'::jsonb, 'and nobody has voted');
select lives_ok($$ select public.post_to_front(tests.b(), 'Six', '', tests.req(7), '{}', null, null, false, null, '[]', null, '["a","b","c","d","e","f"]') $$, 'six is the most');
select is(public.post_to_front(tests.b(), 'Dinner?', '', tests.req(6), '{}', null, null, false, null, '[]', null, '["Tacos", " Pizza ", "Ramen"]')::text,
  (tests.post('Dinner?') ->> 'id'), 'a retry is the same poll');
select is(tests.options('Dinner?'), 3, 'and not a second set of choices');

-- Voting
select tests.act_as(2);
select lives_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 0)) $$);
select is(tests.post('Dinner?') #> '{poll,options,0,votes}', jsonb_build_array(tests.uid(2)), 'the vote shows who');
select lives_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 2), true) $$, 'voting again moves the vote');
select is(tests.post('Dinner?') #> '{poll,options,0,votes}', '[]'::jsonb);
select is(tests.post('Dinner?') #> '{poll,options,2,votes}', jsonb_build_array(tests.uid(2)));
select lives_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 2)) $$, 'the same vote twice is fine');
select is(tests.votes('Dinner?'), '1'::jsonb, 'one vote each');
select lives_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 0), false) $$, 'taking back a choice you did not pick does nothing');
select is(tests.post('Dinner?') #> '{poll,options,2,votes}', jsonb_build_array(tests.uid(2)));
select tests.act_as(3);
select lives_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 2)) $$);
select tests.act_as(1);
select is(tests.post('Dinner?') #> '{poll,options,2,votes}', jsonb_build_array(tests.uid(2), tests.uid(3)), 'oldest first');
select tests.act_as(2);
select lives_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 2), false) $$, 'and a vote can be taken back');
select is(tests.post('Dinner?') #> '{poll,options,2,votes}', jsonb_build_array(tests.uid(3)));
select throws_ok($$ select public.vote_in_poll(gen_random_uuid()) $$, 'Poll not found.');

-- Someone outside cannot vote, and blocked people's votes are hidden.
select tests.act_as(6);
select throws_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 0)) $$, 'Post not found.');
select tests.act_as(1);
select tests.block(1, 3);
select tests.act_as(1);
select is(tests.post('Dinner?') #> '{poll,options,2,votes}', '[]'::jsonb, 'a blocked person''s vote is hidden');
select tests.act_as(3);
select throws_ok($$ select public.vote_in_poll(tests.opt('Dinner?', 0)) $$, 'Poll not found.');
reset role;
delete from bubble_private.blocks;

-- Replies that recommend something
select tests.act_as(2);
select throws_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Try this', tests.req(20), 'Hot Ones', 'Shows', null) $$, 'Choose 1 to 5 bubbles.');
select throws_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Try this', tests.req(20), 'Hot Ones', 'Shows', 9) $$, 'Choose 1 to 5 bubbles.');
select throws_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, '  ', tests.req(20), 'Hot Ones', 'Shows', 4) $$, 'Use 1–1000 characters for a reply.');
select throws_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Try this', tests.req(20), null, null, 4) $$, 'Say what you’re rating.');
select is(tests.plain_replies(2), 0, 'nothing was saved by the bad ones');
select lives_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Try this', tests.req(21), 'Hot Ones', 'Shows', 4) $$);
select is(tests.post('Plain') #>> '{replies,0,text}', 'Try this');
select is((tests.post('Plain') #> '{replies,0,rec}') - 'thingId'::text, '{"n": 4, "list": "Shows", "title": "Hot Ones"}'::jsonb, 'the reply carries what it recommends');
select is(tests.post('Plain') #> '{replies,0,rec,thingId}', to_jsonb(tests.thing_id('Hot Ones')), 'pointing at the thing');
select is(public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Try this', tests.req(21), 'Hot Ones', 'Shows', 4) ->> 'id', tests.post('Plain') #>> '{replies,0,id}', 'a retry is the same reply');
select is(public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Try this', tests.req(21), 'Hot Ones', 'Shows', 4) ->> 'thingId', tests.post('Plain') #>> '{replies,0,rec,thingId}', 'and says what it recommended');
select is(jsonb_array_length(tests.post('Plain') -> 'replies'), 1);
select throws_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Different', tests.req(21), 'Hot Ones', 'Shows', 4) $$, 'This request id was already used with different input.');
select tests.act_as(3);
select lives_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Loved it', tests.req(22), 'hot ones', 'shows', 5) $$, 'a second person recommends it too');
select is(tests.thing_count('hot ones'), 1, 'it is the same entry');
select is(tests.score_count('hot ones'), 2, 'with a score each');
select is(tests.post('Plain') #> '{replies,1,rec,n}', '5'::jsonb);
select is(tests.post('Plain') #>> '{replies,1,rec,title}', 'Hot Ones', 'under the name it already had');
select lives_ok($$ select public.reply_with_rec((tests.post('Plain') ->> 'id')::uuid, 'Just saying', tests.req(23), null, null, null) $$, 'a reply without a recommendation still works');
select is(tests.post('Plain') #> '{replies,2,rec}', 'null'::jsonb);
select is(tests.replies_told(1), 3, 'the author hears about each reply');
-- Someone outside the bubble cannot recommend in it.
select tests.act_as(6);
select throws_ok($$ select public.reply_with_rec(tests.post_id('Plain'), 'Hi', tests.req(24), 'Hot Ones', null, 3) $$, 'Post not found.');
select tests.act_as(1);

-- Blocked people's recommendations are hidden like their replies.
reset role;
select tests.block(1, 3);
select tests.act_as(1);
select is(jsonb_array_length(tests.post('Plain') -> 'replies'), 1, 'a blocked person''s reply is hidden');
reset role;
delete from bubble_private.blocks;

-- Taking the thing away leaves the reply standing without it.
delete from bubble_private.things where title = 'Hot Ones';
select tests.act_as(1);
select is(tests.post('Plain') #> '{replies,0,rec}', 'null'::jsonb, 'a reply whose thing is gone just has its words');
select is(jsonb_array_length(tests.post('Plain') -> 'replies'), 3);

select * from finish();
rollback;
