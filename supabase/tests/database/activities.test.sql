begin;
select no_plan();

create schema tests;
create table tests.kv (k text primary key, v text);
grant usage on schema tests to anon, authenticated;
grant all on tests.kv to authenticated;
create function tests.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.get(key text) returns uuid language sql stable as
  $$ select v::uuid from tests.kv where k = key $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('20000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (member), 3 Cara (outsider with her own bubble), 4 Dan (member, removed later)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Elsewhere', tests.uid(3));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001'), ('other', 'b0000000-0000-4000-8000-000000000002');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member'),
  (tests.get('bubble'), tests.uid(4), 'member'), (tests.get('other'), tests.uid(3), 'admin');

-- Creating ------------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'ramen', (public.create_post(tests.get('bubble'), 'activity', '', tests.req(1), 'ate', '  Marufuku Ramen ', null))->>'id';
select is(public.get_post(tests.get('ramen'))->'post'->'activity', '{"type":"ate","title":"Marufuku Ramen","verdict":null,"rating":null,"links":[],"emoji":null}'::jsonb,
  'an activity without a verdict is just sharing');
select is(public.get_post(tests.get('ramen'))->'post'->>'body', '', 'commentary is optional on an activity');
select is(public.get_post(tests.get('ramen'))->'post'->>'kind', 'activity', 'the post kind is activity');
select is(public.list_recommendations(tests.get('bubble'))->'items', '[]'::jsonb, 'sharing without a verdict leaves it out of history');
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(1), 'ate', 'Marufuku Ramen', null)->>'id', tests.get('ramen')::text,
  'retrying an activity post does not duplicate it');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', 'x', tests.req(1), 'ate', 'Marufuku Ramen', null)$$,
  '%different input%', 'reusing a request id with other input is rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(2), 'flew', 'x', null)$$, 'Choose an activity.', 'unknown activity types are rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(3), null, 'x', null)$$, 'Choose an activity.', 'an activity needs a type');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(4), 'ate', '   ', null)$$, 'Use 1–120 characters%', 'an activity needs a title');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(5), 'ate', repeat('x', 121), null)$$, 'Use 1–120 characters%', 'titles are limited to 120 characters');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', repeat('x', 2001), tests.req(6), 'ate', 'x', null)$$, 'Use up to 2000%', 'comments are limited to 2000 characters');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(7), 'ate', 'x', 6::smallint)$$, 'Choose 1 to 5 stars.', 'a rating above 5 is rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(7), 'ate', 'x', 0::smallint)$$, 'Choose 1 to 5 stars.', 'a rating below 1 is rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(7), 'ask', 'Which dress?', 3::smallint)$$, 'A question cannot carry a recommendation.', 'a question takes no rating');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'hello', tests.req(8), 'ate', null, null)$$, 'Choose a post type.', 'plain updates cannot carry an activity');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', '', tests.req(9))$$, 'Use 1–2000 characters%', 'plain updates still need text');
reset role;
select is((select count(*)::int from bubble_private.activities a join bubble_private.posts p on p.id = a.post_id where p.bubble_id = tests.get('bubble')), 1, 'rejected requests leave no partial activity');

-- Verdicts ------------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'book', (public.create_post(tests.get('bubble'), 'activity', 'Loved the ending', tests.req(10), 'read', 'Project Hail Mary', 5::smallint))->>'id';
select is(public.get_post(tests.get('book'))->'post'->'activity'->>'verdict', 'highly_recommend', 'a rating can be added when posting, and gives its verdict');
select is(public.get_post(tests.get('book'))->'post'->'activity'->>'rating', '5', 'the post carries its stars');
insert into tests.kv select 'ask', (public.create_post(tests.get('bubble'), 'activity', '', tests.req(12), 'ask', 'Which dress looks better?'))->>'id';
insert into tests.kv select 'did', (public.create_post(tests.get('bubble'), 'activity', 'It was close', tests.req(13), 'did', 'I ran 10k on Sunday'))->>'id';
select is(public.get_post(tests.get('ask'))->'post'->'activity'->>'type', 'ask', 'a question is its own activity type');
select is(public.get_post(tests.get('did'))->'post'->'activity'->>'title', 'I ran 10k on Sunday', 'a free-text title is kept whole');
select throws_ilike($$select public.set_rating(tests.get('ask'), 3::smallint, 1)$$, 'A question cannot carry a recommendation.', 'a question cannot be rated later');
select is(jsonb_array_length(public.list_recommendations(tests.get('bubble'))->'items'), 1, 'a verdict puts the post in history');
select is(public.list_recommendations(tests.get('bubble'))->'items'->0->>'postId', tests.get('book')::text, 'the entry points at the original post');
select is(public.list_recommendations(tests.get('bubble'))->'items'->0->>'authorName', 'Bob', 'the entry names the author');

select is(public.set_rating(tests.get('ramen'), 3::smallint, 1)->'activity'->>'verdict', 'mixed', 'a rating can be added later');
select is(jsonb_array_length(public.list_recommendations(tests.get('bubble'))->'items'), 2, 'the new rating appears in history');
select throws_ilike($$select public.set_rating(tests.get('ramen'), 1::smallint, 1)$$, '%changed by someone else%', 'a stale version is a conflict');
select is(public.set_rating(tests.get('ramen'), 2::smallint, 2)->'activity'->>'verdict', 'would_skip', 'a rating can be changed');
select is(public.list_recommendations(tests.get('bubble'), 'ate')->'items'->0->>'verdict', 'would_skip', 'history shows the current verdict');
select is(public.list_recommendations(tests.get('bubble'), 'ate')->'items'->0->>'rating', '2', 'history shows the current stars');
select throws_ilike($$select public.set_rating(tests.get('ramen'), 6::smallint, 3)$$, 'Choose 1 to 5 stars.', 'out-of-range stars are rejected on change');
select is(public.set_rating(tests.get('ramen'), 4::smallint, 3)->'activity'->>'verdict', 'highly_recommend', '4 stars is a high recommendation');
select is(public.set_rating(tests.get('ramen'), 1::smallint, 4)->'activity'->>'verdict', 'would_skip', '1 star is would skip');
select is(public.set_rating(tests.get('ramen'), null, 5)->'activity'->>'rating', null, 'a rating can be cleared');
select is(jsonb_array_length(public.list_recommendations(tests.get('bubble'))->'items'), 1, 'clearing removes it from history');
reset role;
select is((select count(*)::int from bubble_private.recommendations where post_id = tests.get('ramen')), 0, 'clearing deletes the entry');
select tests.act_as(2);
select public.set_rating(tests.get('ramen'), 3::smallint, 6);
select public.set_rating(tests.get('ramen'), 1::smallint, 7);
reset role;
select is((select count(*)::int from bubble_private.recommendations where post_id = tests.get('ramen')), 1, 'changing a verdict updates the same entry');
select tests.act_as(2);
select public.set_rating(tests.get('ramen'), null, 8);
reset role;

select tests.act_as(1);
select throws_ilike($$select public.set_rating(tests.get('ramen'), 3::smallint, 9)$$, 'Only the author can change a recommendation.', 'even an admin cannot change someone else''s verdict');
insert into tests.kv select 'plain', (public.create_post(tests.get('bubble'), 'update', 'hello', tests.req(11)))->>'id';
select throws_ilike($$select public.set_rating(tests.get('plain'), 3::smallint, 1)$$, 'Choose an activity post.', 'only activity posts take a rating');
reset role;

-- Editing -------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.edit_post(tests.get('ramen'), '', 9)->>'body', '', 'an activity comment can be emptied');
select is(public.edit_post(tests.get('ramen'), 'Great broth', 10)->>'body', 'Great broth', 'an activity comment can be edited');
select is(public.get_post(tests.get('ramen'))->'post'->'activity'->>'title', 'Marufuku Ramen', 'editing keeps the title');
reset role;
select tests.act_as(1);
select throws_ilike($$select public.edit_post(tests.get('plain'), '', 1)$$, 'Use 1–2000 characters%', 'plain posts cannot be emptied');
reset role;

-- History -------------------------------------------------------------------------------------------
select tests.act_as(2);
select public.set_rating(tests.get('ramen'), 5::smallint, 11);
select is(jsonb_array_length(public.list_recommendations(tests.get('bubble'))->'items'), 2, 'both entries are in history');
select is(public.list_recommendations(tests.get('bubble'))->'items'->0->>'postId', tests.get('book')::text, 'newest post first');
select is(jsonb_array_length(public.list_recommendations(tests.get('bubble'), 'read')->'items'), 1, 'history filters by activity type');
select is(jsonb_array_length(public.list_recommendations(tests.get('bubble'), 'made')->'items'), 0, 'an empty type has no entries');
select throws_ilike($$select public.list_recommendations(tests.get('bubble'), 'flew')$$, 'Choose an activity.', 'history rejects unknown types');
select throws_ilike($$select public.list_recommendations(tests.get('bubble'), null, now(), null)$$, '%complete cursor%', 'half a cursor is rejected');
do $$
declare c jsonb; n int; seen text := ''; page jsonb;
begin
  for n in 1..3 loop
    perform public.create_post(tests.get('bubble'), 'activity', '', tests.req(20 + n), 'went', 'Place ' || n, 3::smallint);
  end loop;
  c := null;
  loop
    page := public.list_recommendations(tests.get('bubble'), null, (c->>'createdAt')::timestamptz, (c->>'id')::uuid, 2);
    seen := seen || jsonb_array_length(page->'items') || ',';
    c := page->'nextCursor';
    exit when c is null or jsonb_typeof(c) = 'null';
  end loop;
  perform set_config('tests.seen', seen, true);
end $$;
select is(current_setting('tests.seen'), '2,2,1,', 'keyset paging visits every entry once');
reset role;

-- Links in titles ---------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(50), 'did', 'I am reading The Kite Runner at Blue Bottle', null, '{}', null,
  '[{"kind":"book","text":"The Kite Runner","url":"https://openlibrary.org/works/OL45883W","junk":1},{"kind":"place","text":"Blue Bottle","lat":37.7,"lng":-122.4}]')
  -> 'activity' -> 'links',
  '[{"kind":"book","text":"The Kite Runner","url":"https://openlibrary.org/works/OL45883W"},{"kind":"place","text":"Blue Bottle","lat":37.7,"lng":-122.4}]'::jsonb,
  'a post keeps its links in order and drops anything unknown');
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(51), 'did', 'I ran 10k', null)->'activity'->'links', '[]'::jsonb, 'no links by default');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(52), 'did', 'I ran 10k', null, '{}', null,
  '[{"kind":"place","text":"Dolores Park","lat":37.7,"lng":-122.4}]')$$, '%Check the links%', 'a link must name words in the title');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(53), 'did', 'I read Dune', null, '{}', null,
  '[{"kind":"book","text":"Dune","url":"https://evil.example/works/OL1W"}]')$$, '%Check the links%', 'a book can only link to Open Library');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(54), 'did', 'I ran at the park', null, '{}', null,
  '[{"kind":"place","text":"the park","lat":99,"lng":0}]')$$, '%Check the links%', 'a place needs real coordinates');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'Hi', tests.req(56), null, null, null, '{}', null,
  '[{"kind":"place","text":"Hi","lat":1,"lng":1}]')$$, '%Choose a post type%', 'a plain post has no links');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(57), 'did', 'a b c d e f', null, '{}', null,
  '[{"kind":"place","text":"a","lat":1,"lng":1},{"kind":"place","text":"b","lat":1,"lng":1},{"kind":"place","text":"c","lat":1,"lng":1},
    {"kind":"place","text":"d","lat":1,"lng":1},{"kind":"place","text":"e","lat":1,"lng":1},{"kind":"place","text":"f","lat":1,"lng":1}]')$$,
  '%Check the links%', 'a title carries at most 5 links');
reset role;

-- Labels --------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(60), 'did', 'I cooked dinner', null, '{}', null, '[]', ' 🧑‍🍳 ')
  -> 'activity' ->> 'emoji', '🧑‍🍳', 'a post keeps its label, even one made of several characters');
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(61), 'did', 'I cooked dinner', null, '{}', null, '[]', '')
  -> 'activity' -> 'emoji', 'null'::jsonb, 'a blank label means no label');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(62), 'did', 'I cooked dinner', null, '{}', null, '[]', 'cooking')$$,
  '%one emoji%', 'a label is an emoji, not words');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(63), 'did', 'I cooked dinner', null, '{}', null, '[]', '📖📖📖📖📖📖📖📖📖📖📖📖📖')$$,
  '%one emoji%', 'a label is short');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'Hi', tests.req(64), null, null, null, '{}', null, '[]', '📖')$$,
  '%Choose a post type%', 'a plain post has no label');
reset role;

-- Tags ----------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(70), 'did', '@Bob finished a 10k on Sunday', null, '{}', null,
  jsonb_build_array(jsonb_build_object('kind', 'member', 'text', '@Bob', 'userId', tests.uid(2), 'junk', 1)))
  -> 'activity' -> 'links', jsonb_build_array(jsonb_build_object('kind', 'member', 'text', '@Bob', 'userId', tests.uid(2))),
  'a post can tag a member of the bubble');
reset role;
select is((select count(*)::int from bubble_private.notifications where user_id = tests.uid(2) and kind = 'mention'), 1,
  'the tagged person is notified');
select is((select count(*)::int from bubble_private.notifications where user_id = tests.uid(1) and kind = 'mention'), 0,
  'the author is not');
select tests.act_as(2);
select is(public.list_notifications() -> 'items' -> 0 ->> 'kind', 'mention', 'it shows in the tagged person''s bell');
reset role;
select tests.act_as(1);
select throws_ilike(format($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(71), 'did', '@Cara ran', null, '{}', null,
  '[{"kind":"member","text":"@Cara","userId":"%s"}]')$$, tests.uid(3)), '%Check the people you tagged%', 'someone outside the bubble cannot be tagged');
select throws_ilike(format($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(72), 'did', '@Alice ran', null, '{}', null,
  '[{"kind":"member","text":"@Alice","userId":"%s"}]')$$, tests.uid(1)), '%Check the people you tagged%', 'you cannot tag yourself');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(73), 'did', '@Bob ran', null, '{}', null,
  '[{"kind":"member","text":"@Bob","userId":"not-a-user"}]')$$, '%Check the links%', 'a tag needs a real user id');
select throws_ilike(format($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(74), 'did', 'Bob ran', null, '{}', null,
  '[{"kind":"member","text":"Bob","userId":"%s"}]')$$, tests.uid(2)), '%Check the links%', 'a tag is written with an @');
reset role;
insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(2), tests.uid(1));
select tests.act_as(1);
select throws_ilike(format($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(75), 'did', '@Bob ran', null, '{}', null,
  '[{"kind":"member","text":"@Bob","userId":"%s"}]')$$, tests.uid(2)), '%Check the people you tagged%', 'a person who blocked you cannot be tagged');
reset role;
delete from bubble_private.blocks;
select tests.act_as(1);
select is(public.create_post(tests.get('bubble'), 'activity', '', tests.req(70), 'did', '@Bob finished a 10k on Sunday', null, '{}', null,
  jsonb_build_array(jsonb_build_object('kind', 'member', 'text', '@Bob', 'userId', tests.uid(2)))) -> 'activity' -> 'links' -> 0 ->> 'text', '@Bob',
  'sending the same post again returns it');
reset role;
select is((select count(*)::int from bubble_private.notifications where user_id = tests.uid(2) and kind = 'mention'), 1,
  'and tells nobody twice');

-- Boundaries ----------------------------------------------------------------------------------------
select tests.act_as(3);
select throws_ilike($$select public.list_recommendations(tests.get('bubble'))$$, '%Bubble not found%', 'an outsider cannot read history');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'activity', '', tests.req(40), 'ate', 'x', null)$$, '%Bubble not found%', 'an outsider cannot share an activity');
select is(public.list_recommendations(tests.get('other'))->'items', '[]'::jsonb, 'other bubbles never inherit entries');
reset role;
select tests.act_as(1);
select throws_like($$select * from bubble_private.recommendations$$, '%permission denied%', 'clients cannot read recommendations directly');
reset role;

-- Deleting and losing access ---------------------------------------------------------------------------
select tests.act_as(2);
select public.delete_post(tests.get('book'));
reset role;
select is((select count(*)::int from bubble_private.recommendations where post_id = tests.get('book')), 0, 'deleting the post removes its entry');
select is((select count(*)::int from bubble_private.activities where post_id = tests.get('book')), 0, 'deleting the post removes its activity');
select tests.act_as(1);
select public.remove_member(tests.get('bubble'), tests.uid(2));
reset role;
select tests.act_as(2);
select throws_ilike($$select public.list_recommendations(tests.get('bubble'))$$, '%Bubble not found%', 'a removed member loses history access');
select throws_ilike($$select public.set_rating(tests.get('ramen'), null, 7)$$, '%Post not found%', 'a removed member cannot change a rating');
reset role;

select * from finish();
rollback;
