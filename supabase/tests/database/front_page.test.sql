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
create function tests.thing(t text) returns uuid language sql stable security definer as $$ select id from bubble_private.things where title = t $$;
create function tests.ask() returns uuid language sql stable security definer as $$ select id from bubble_private.posts where asks $$;
create function tests.front(path text) returns jsonb language sql as $$ select public.get_front(tests.b()) #> path::text[] $$;
create function tests.count_of(path text) returns int language sql as $$ select jsonb_array_length(tests.front(path)) $$;
create function tests.block(a int, b int) returns void language sql security definer as
  $$ insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(a), tests.uid(b)) $$;
create function tests.photo(n int, who int) returns uuid language sql security definer as
  $$ insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state)
     values (('d0000000-0000-4000-8000-00000000000' || n)::uuid, tests.b(), tests.uid(who), 'image/jpeg', 10, 'ready') returning id $$;
create function tests.age(d interval) returns void language sql security definer as
  $$ update bubble_private.posts set created_at = created_at - d; update bubble_private.event_occurrences set starts_at = starts_at - d, local_date = local_date - 30 $$;

-- 1 Ana, 2 Bob, who runs the bubble, and 3 Cara are members. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role) select tests.b(), tests.uid(n), case n when 2 then 'admin' else 'member' end from generate_series(1, 3) n;

select tests.act_as(6);
select throws_ok($$ select public.get_front(tests.b()) $$, 'Bubble not found.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Hi', '', tests.req(1)) $$, 'Bubble not found.');
select throws_ok($$ select public.start_album(tests.b(), 'Hi', 'UTC', tests.req(1)) $$, 'Bubble not found.');
select throws_ok($$ select * from bubble_private.things $$, '42501');
select is(public.get_front_cards(), '{"latest": [], "memories": []}'::jsonb, 'no bubbles, no cards');
select is(has_function_privilege('anon', 'public.get_front(uuid)', 'execute'), false, 'signed-out people read nothing');

select tests.act_as(1);
select is(tests.count_of('{posts}'), 0, 'a new bubble starts empty');
select is(public.get_front_cards(), '{"latest": [], "memories": []}'::jsonb, 'and so does the main page');
select throws_ok($$ select public.post_to_front(tests.b(), ' ', '', tests.req(1)) $$, 'Use 1–120 characters for the headline.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Past Lives', '', tests.req(1), '{}', 'Movies', 6) $$, 'Choose 1 to 5 bubbles.');
select lives_ok($$ select public.post_to_front(tests.b(), 'I got the job', 'Drinks on me.', tests.req(2)) $$);
select is(public.post_to_front(tests.b(), 'I got the job', 'Drinks on me.', tests.req(2))::text, tests.front('{posts,0,id}') #>> '{}', 'a retry is the same post');
select is(tests.count_of('{posts}'), 1);
select is(tests.front('{posts,0,kind}') #>> '{}', 'tea');
-- Reactions
select is(tests.front('{posts,0,reacts}'), '{}'::jsonb, 'nobody has reacted yet');
select throws_ok($$ select public.set_reaction((tests.front('{posts,0,id}') #>> '{}')::uuid, null, 'rude words', true) $$, 'Choose a reaction.');
select tests.act_as(3);
select lives_ok($$ select public.set_reaction((tests.front('{posts,0,id}') #>> '{}')::uuid, null, r, true) from unnest(array['fr', '🚀', 'love']) r $$, 'a word, any emoji, or the heart');
select tests.act_as(1);
select is(tests.front('{posts,0,reacts}'), jsonb_build_object('fr', jsonb_build_array(tests.uid(3)), '🚀', jsonb_build_array(tests.uid(3))), 'everyone sees who gave what, with the heart kept apart');
select is(tests.count_of('{posts,0,loves}'), 1);
select tests.act_as(3);
select lives_ok($$ select public.set_reaction((tests.front('{posts,0,id}') #>> '{}')::uuid, null, r, false) from unnest(array['🚀', 'love']) r $$, 'and takes them back');
select is(tests.front('{posts,0,reacts}'), jsonb_build_object('fr', jsonb_build_array(tests.uid(3))));
select tests.act_as(1);
select lives_ok($$ select public.post_to_front(tests.b(), 'Past Lives', 'Cried.', tests.req(3), '{}', 'Movies', 5) $$);
select is(public.get_front_cards() #>> '{latest,0,post,title}', 'Past Lives', 'the newest thing is first on the main page');

select tests.act_as(3);
select lives_ok($$ select public.want_thing(tests.thing('Past Lives'), true) $$);
select is(tests.count_of('{things,0,wants}'), 1);
select lives_ok($$ select public.post_to_front(tests.b(), 'past lives', '', tests.req(4), '{}', 'movies', 3) $$);
select is(tests.count_of('{things}'), 1, 'the same thing is on the list once, however it is typed');
select is(tests.count_of('{things,0,scores}'), 2);
select is(tests.count_of('{things,0,wants}'), 0, 'having done it, you no longer want to');
select lives_ok($$ select public.score_thing(tests.thing('Past Lives'), 4, 'Slow') $$);
select is(tests.count_of('{things,0,scores}'), 2, 'a second score replaces the first');
select is(public.get_front_cards() #>> '{latest,2,post,title}', 'I got the job', 'with older ones after it');
select is((public.get_front_cards() #>> '{latest,0,score}')::numeric, 4.5, 'the score is everyone together');
select throws_ok($$ select public.delete_post((select (x ->> 'id')::uuid from jsonb_array_elements(tests.front('{posts}')) x where x ->> 'title' = 'I got the job')) $$,
  'Only the author or a bubble admin can delete a post.');

select tests.act_as(6);
select throws_ok($$ select public.score_thing(tests.thing('Past Lives'), 1) $$, 'That isn’t on the list any more.');
select throws_ok($$ select public.want_thing(tests.thing('Past Lives'), true) $$, 'That isn’t on the list any more.');

-- Taking a rec down.
select tests.act_as(1);
select lives_ok($$ select public.post_to_front(tests.b(), 'Alone', '', tests.req(5), '{}', 'Books', 5) $$);
select lives_ok($$ select public.delete_post((tests.front('{posts,0,id}') #>> '{}')::uuid) $$);
select is(tests.thing('Alone'), null, 'a thing only you scored leaves with your post');
select lives_ok($$ select public.delete_post((select (x ->> 'id')::uuid from jsonb_array_elements(tests.front('{posts}')) x where x ->> 'title' = 'Past Lives' and x ->> 'by' = tests.uid(1)::text)) $$);
select isnt(tests.thing('Past Lives'), null, 'one others scored stays');

-- Asking for something.
select lives_ok($$ select public.post_to_front(tests.b(), 'Anyone have a ladder?', '', tests.req(20), '{}', null, null, true) $$);
select is(tests.front('{posts,0,asks}'), 'true'::jsonb);
select throws_ok($$ select public.offer_help(tests.ask(), true) $$, 'This is your own post.');
select throws_ok($$ select public.offer_help((tests.front('{posts,1,id}') #>> '{}')::uuid, true) $$, 'This post isn’t asking for anything.');
select tests.act_as(6);
select throws_ok($$ select public.offer_help(tests.ask(), true) $$, 'Post not found.');
select tests.act_as(3);
select lives_ok($$ select public.offer_help(tests.ask(), true) $$);
select lives_ok($$ select public.offer_help(tests.ask(), true) $$, 'saying it twice is saying it once');
select is(tests.front('{posts,0,helpers}'), jsonb_build_array(tests.uid(3)));
select tests.act_as(1);
select is((select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') x where x ->> 'kind' = 'offer'), 1, 'whoever asked hears about it');
select tests.act_as(3);
select lives_ok($$ select public.offer_help(tests.ask(), false) $$);
select is(tests.count_of('{posts,0,helpers}'), 0);
select tests.act_as(1);
select is((select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') x where x ->> 'kind' = 'offer'), 0, 'until they take it back');
select lives_ok($$ select public.delete_post(tests.ask()) $$);

-- A sentence stays a sentence, with what it rates beside it.
select lives_ok($$ select public.post_to_front(tests.b(), 'I went to din tai fung today', '', tests.req(21), '{}', '', 4, false, 'Din Tai Fung') $$, 'no list is fine');
select is(tests.front('{posts,0,title}') #>> '{}', 'I went to din tai fung today');
select is((select x ->> 'list' from jsonb_array_elements(tests.front('{things}')) x where x ->> 'title' = 'Din Tai Fung'), '');
select tests.act_as(3);
select throws_ok($$ select public.set_thing_list(tests.thing('Din Tai Fung'), 'Food') $$, 'Only whoever added it can move it.');
select lives_ok($$ select public.post_to_front(tests.b(), 'Same', '', tests.req(22), '{}', 'Food', 5, false, 'din tai fung') $$);
select is((select x ->> 'list' from jsonb_array_elements(tests.front('{things}')) x where x ->> 'title' = 'Din Tai Fung'), 'Food', 'the next one can start its list');
select is((select count(*)::int from jsonb_array_elements(tests.front('{things}')) x where lower(x ->> 'title') = 'din tai fung'), 1, 'and it is still one thing');
select tests.act_as(1);
select lives_ok($$ select public.set_thing_list(tests.thing('Din Tai Fung'), '') $$);
select throws_ok($$ select public.post_to_front(tests.b(), 'Hm', '', tests.req(23), '{}', null, 3) $$, 'Say what you’re rating.');

-- Photos have to be yours, and finished.
select throws_ok($$ select public.post_to_front(tests.b(), 'Look', '', tests.req(6), array[tests.photo(1, 3)]) $$, 'Choose files that finished uploading.');
select lives_ok($$ select public.post_to_front(tests.b(), 'Look', '', tests.req(7), array[tests.photo(2, 1)]) $$);
select is(tests.count_of('{posts,0,photos}'), 1);

-- Plans.
select lives_ok($$ select public.create_event(tests.b(), 'Dumplings', 'in_person', 'UTC', '20:00', array[(now() at time zone 'UTC')::date + 2], tests.req(8), 'Bring a drink', 'Ana’s') $$);
select is(tests.front('{posts,0,kind}') #>> '{}', 'plan');
select lives_ok($$ select public.set_rsvp((tests.front('{posts,0,plan,eventId}') #>> '{}')::uuid, 'yes') $$);
select is(tests.front('{posts,0,plan,going,0}') #>> '{}', tests.uid(1)::text);
select is(tests.front('{posts,0,body}') #>> '{}', 'Bring a drink');

-- Albums.
select lives_ok($$ select public.start_album(tests.b(), 'Big Sur', 'UTC', tests.req(9)) $$);
select is(tests.front('{albums,0,title}') #>> '{}', 'Big Sur');
select is((public.list_upcoming_plans() ->> 'total')::int, 1, 'an album is not a plan');
reset role;
select is((select count(*)::int from bubble_private.notifications where user_id = tests.uid(2) and kind = 'event_created'), 1, 'so only the plan is announced');
select tests.act_as(1);
select lives_ok($$ select public.add_event_media((tests.front('{albums,0,id}') #>> '{}')::uuid, array[tests.photo(3, 1)], tests.req(10)) $$);
select is(tests.count_of('{albums,0,photos}'), 1);
-- Everyone else hears about new photos in their notifications, once a day for each person and album.
select lives_ok($$ select public.add_event_media((tests.front('{albums,0,id}') #>> '{}')::uuid, array[tests.photo(4, 1), tests.photo(5, 1)], tests.req(12)) $$);
select is((select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') x where x ->> 'kind' = 'photos'), 0, 'not the one who added them');
select tests.act_as(3);
select is((select jsonb_agg(x -> 'detail') from jsonb_array_elements(public.list_notifications() -> 'items') x where x ->> 'kind' = 'photos'), '["3"]'::jsonb, 'one line that counts up');
reset role;
select is((select count(*)::int from bubble_private.push_jobs j join bubble_private.notifications n on n.id = j.notification_id where n.kind = 'photos'), 0, 'and no alert');
select tests.act_as(1);
select lives_ok($$ select public.write_lore(tests.b(), 'There in five', tests.uid(3), 'Took an hour', tests.req(11)) $$);
select is(tests.front('{lines,0,by}') #>> '{}', tests.uid(3)::text);

-- Blocking hides both ways.
reset role;
select tests.block(3, 1);
select tests.act_as(3);
select is((select count(*)::int from jsonb_array_elements(tests.front('{posts}')) x where x ->> 'by' = tests.uid(1)::text), 0, 'nothing from someone you blocked');
select is(tests.count_of('{things,0,scores}'), null, 'or that they put on a list');
select is((select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') x where x ->> 'kind' = 'photos'), 0, 'or about their photos');
select is((select count(*)::int from jsonb_array_elements(tests.front('{people}')) x where x ->> 'id' = tests.uid(1)::text), 0);
reset role;
delete from bubble_private.blocks;

-- Tagging: only people here, never yourself, and each is told once.
create function tests.tag(n int, said text) returns jsonb language sql immutable as $$ select jsonb_build_array(jsonb_build_object('userId', tests.uid(n), 'said', said)) $$;
select tests.act_as(1);
select throws_ok($$ select public.post_to_front(tests.b(), 'With Fay', '', tests.req(40), p_tags => tests.tag(6, 'Fay')) $$, 'Check the people you tagged.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Me', '', tests.req(40), p_tags => tests.tag(1, 'Ana')) $$, 'Check the people you tagged.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bob', '', tests.req(40), p_tags => tests.tag(2, '')) $$, 'Check the people you tagged.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bob', '', tests.req(40), p_tags => '[{"userId": "x", "said": "Bob"}]') $$, 'Check the people you tagged.');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bob', '', tests.req(40), p_tags => '{}') $$, 'Tag up to 20 people.');
select throws_ok($$ select * from bubble_private.post_tags $$, '42501');
select lives_ok($$ select public.post_to_front(tests.b(), 'Dinner with Bob', '', tests.req(41), p_tags => tests.tag(2, 'Bob') || tests.tag(2, 'Bob')) $$);
select lives_ok($$ select public.post_to_front(tests.b(), 'Dinner with Bob', '', tests.req(41), p_tags => tests.tag(2, 'Bob') || tests.tag(2, 'Bob')) $$, 'a retry is fine');
select is(tests.front('{posts,0,tags}'), jsonb_build_array(jsonb_build_object('id', tests.uid(2), 'said', 'Bob')));
select tests.act_as(2);
select is((select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') x where x ->> 'kind' = 'mention'), 1, 'told once');
reset role;
select tests.block(3, 2);
select tests.act_as(3);
select is(tests.front('{posts,0,tags}'), '[]'::jsonb, 'a blocked person is not shown as tagged');
select throws_ok($$ select public.post_to_front(tests.b(), 'Bob', '', tests.req(42), p_tags => tests.tag(2, 'Bob')) $$, 'Check the people you tagged.');
reset role;
delete from bubble_private.blocks;

-- When nothing is new, a memory.
select tests.age('30 days');
select tests.act_as(2);
select is(jsonb_array_length(public.get_front_cards() -> 'latest'), 0);
select is(public.get_front_cards() #>> '{memories,0,title}', 'Big Sur');

select * from finish();
rollback;
