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

-- Boundaries ----------------------------------------------------------------------------------------
set local role anon;
select throws_like($$select public.list_feed(tests.get('bubble'))$$, '%permission denied%', 'anonymous callers cannot read a feed');
reset role;
select tests.act_as(1);
select throws_like($$select * from bubble_private.posts$$, '%permission denied%', 'clients cannot read post tables directly');
reset role;

select tests.act_as(3);
select throws_ilike($$select public.list_feed(tests.get('bubble'))$$, '%Bubble not found%', 'an outsider cannot read the feed');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'hi', tests.req(1))$$, '%Bubble not found%', 'an outsider cannot post');
reset role;

-- Posting --------------------------------------------------------------------------------------------
select tests.act_as(1);
insert into tests.kv select 'first', (public.create_post(tests.get('bubble'), 'update', '  Hello bubble  ', tests.req(1)))->>'id';
select is((public.get_post(tests.get('first'))->'post'->>'body'), 'Hello bubble', 'the body is trimmed');
select is((public.get_post(tests.get('first'))->'post'->>'authorName'), 'Alice', 'the author comes from the session');
select is((public.create_post(tests.get('bubble'), 'update', 'Hello bubble', tests.req(1)))->>'id', (select v from tests.kv where k = 'first'),
  'retrying a request id returns the original post');
select is(jsonb_array_length(public.list_feed(tests.get('bubble'))->'items'), 1, 'the retry created no duplicate');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'Different', tests.req(1))$$, '%different input%',
  'a request id cannot be reused with different input');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', '   ', tests.req(2))$$, '%1–2000 characters%', 'blank posts are rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'poll', 'x', tests.req(2))$$, '%post type%', 'unknown post types are rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', repeat('x', 2001), tests.req(2))$$, '%1–2000 characters%', 'long posts are rejected');
select is((public.create_post(tests.get('bubble'), 'major_update', 'Big news', tests.req(3)))->>'kind', 'major_update', 'a major life update keeps its kind');
reset role;

-- Paging: all posts in one transaction share created_at, so the id tie-breaker must hold the order.
select tests.act_as(2);
select public.create_post(tests.get('bubble'), 'update', 'Post ' || i, tests.req(10 + i)) from generate_series(1, 5) i;
select is(jsonb_array_length(public.list_feed(tests.get('bubble'), null, null, 100)->'items'), 7, 'all posts are listed');
do $$
declare page jsonb; nxt jsonb; seen uuid[] := '{}'; pages int := 0;
begin
  loop
    page := public.list_feed(tests.get('bubble'), (nxt->>'createdAt')::timestamptz, (nxt->>'id')::uuid, 3);
    seen := seen || (select array_agg((x->>'id')::uuid) from jsonb_array_elements(page->'items') x);
    pages := pages + 1;
    nxt := page->'nextCursor';
    exit when nxt is null or jsonb_typeof(nxt) = 'null';
  end loop;
  perform set_config('tests.seen', cardinality(seen)::text || ',' || (select count(distinct s) from unnest(seen) s)::text || ',' || pages::text, true);
end $$;
select is(current_setting('tests.seen'), '7,7,3', 'keyset paging visits every post once');
select throws_ilike($$select public.list_feed(tests.get('bubble'), now(), null)$$, '%complete cursor%', 'half a cursor is rejected');
reset role;

-- Replies ---------------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'reply', (public.add_reply(tests.get('first'), null, 'Welcome!', tests.req(30)))->>'id';
insert into tests.kv select 'nested', (public.add_reply(tests.get('first'), tests.get('reply'), 'Thanks', tests.req(31)))->>'id';
select is(public.add_reply(tests.get('first'), null, 'Welcome!', tests.req(30))->>'id', (select v from tests.kv where k = 'reply'), 'retrying a reply does not duplicate it');
select throws_ilike($$select public.add_reply(tests.get('first'), tests.get('nested'), 'too deep', tests.req(32))$$, '%Reply not found%', 'threads stop at two levels');
select is(public.get_post(tests.get('first'))->'post'->>'replyCount', '2', 'the post counts its replies');
select is(public.get_post(tests.get('first'))->'replies'->1->>'parentId', (select v from tests.kv where k = 'reply'), 'a nested reply points at its parent');
select throws_ilike($$select public.add_reply(tests.get('first'), null, '', tests.req(33))$$, '%1–1000 characters%', 'blank replies are rejected');
reset role;

select tests.act_as(3);
select throws_ilike($$select public.add_reply(tests.get('first'), null, 'psst', tests.req(34))$$, '%Post not found%', 'an outsider cannot reply');
select throws_ilike($$select public.get_post(tests.get('first'))$$, '%Post not found%', 'an outsider cannot open a post from another bubble');
reset role;

-- Reactions -------------------------------------------------------------------------------------------
select tests.act_as(2);
select is(public.set_reaction(tests.get('first'), null, 'love', true)->0->>'count', '1', 'a reaction is counted');
select is(public.set_reaction(tests.get('first'), null, 'love', true)->0->>'count', '1', 'repeating a reaction changes nothing');
select is(public.set_reaction(tests.get('first'), null, 'love', true)->0->>'mine', 'true', 'the viewer sees their own reaction');
reset role;
select tests.act_as(1);
select is(public.set_reaction(tests.get('first'), null, 'love', true)->0->>'count', '2', 'reactions from different people add up');
select is(public.set_reaction(tests.get('first'), null, 'love', false)->0->>'count', '1', 'a reaction can be removed');
select is(jsonb_array_length(public.set_reaction(null, tests.get('reply'), 'laugh', true)), 1, 'replies take reactions');
select throws_ilike($$select public.set_reaction(tests.get('first'), tests.get('reply'), 'like', true)$$, '%post, a reply or a message%', 'a reaction needs exactly one target');
select throws_ilike($$select public.set_reaction(tests.get('first'), null, 'angry', true)$$, '%Choose a reaction%', 'unknown reactions are rejected');
reset role;
select tests.act_as(3);
select throws_ilike($$select public.set_reaction(tests.get('first'), null, 'like', true)$$, '%Post not found%', 'an outsider cannot react');
reset role;

-- Editing ---------------------------------------------------------------------------------------------
select tests.act_as(2);
select throws_ilike($$select public.edit_post(tests.get('first'), 'hijack', 1)$$, '%Only the author%', 'only the author edits');
reset role;
select tests.act_as(1);
select is(public.edit_post(tests.get('first'), 'Hello again', 1)->>'version', '2', 'an edit bumps the version');
select isnt(public.get_post(tests.get('first'))->'post'->>'editedAt', null, 'an edit records when it happened');
select throws_ilike($$select public.edit_post(tests.get('first'), 'stale', 1)$$, '%changed by someone else%', 'a stale edit is rejected');
select is(public.get_post(tests.get('first'))->'post'->>'body', 'Hello again', 'the stale edit changed nothing');
reset role;

-- Deleting --------------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'bobs', (public.create_post(tests.get('bubble'), 'update', 'Bob only', tests.req(40)))->>'id';
reset role;
select tests.act_as(4);
select throws_ilike($$select public.delete_post(tests.get('bobs'))$$, '%author or a bubble admin%', 'a member cannot delete someone else''s post');
select throws_ilike($$select public.delete_reply(tests.get('reply'))$$, '%author or a bubble admin%', 'a member cannot delete someone else''s reply');
reset role;
select tests.act_as(1);
select lives_ok($$select public.delete_post(tests.get('bobs'))$$, 'an admin can delete a member''s post');
reset role;
select is((select count(*)::int from bubble_private.posts where id = tests.get('bobs')), 0, 'the post is gone');
select tests.act_as(2);
select lives_ok($$select public.delete_reply(tests.get('nested'))$$, 'an author can delete their reply');
select is(public.get_post(tests.get('first'))->'post'->>'replyCount', '1', 'the reply count drops');
reset role;
select tests.act_as(1);
select lives_ok($$select public.delete_post(tests.get('first'))$$, 'the author deletes their own post');
reset role;
select is((select count(*)::int from bubble_private.replies where post_id = tests.get('first')), 0, 'deleting a post removes its replies');
select is((select count(*)::int from bubble_private.reactions), 0, 'deleting a post removes its reactions');

-- Losing access ---------------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'kept', (public.create_post(tests.get('bubble'), 'update', 'Still here', tests.req(50)))->>'id';
reset role;
select tests.act_as(1);
select public.remove_member(tests.get('bubble'), tests.uid(4));
reset role;
select tests.act_as(4);
select throws_ilike($$select public.get_post(tests.get('kept'))$$, '%Post not found%', 'a removed member sees no content from a saved link');
select throws_ilike($$select public.list_feed(tests.get('bubble'))$$, '%Bubble not found%', 'a removed member cannot list the feed');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'back?', tests.req(51))$$, '%Bubble not found%', 'a removed member cannot post');
reset role;
select tests.act_as(1);
select public.close_bubble(tests.get('bubble'));
select throws_ilike($$select public.list_feed(tests.get('bubble'))$$, '%Bubble not found%', 'a closed bubble has no feed');
select throws_ilike($$select public.get_post(tests.get('kept'))$$, '%Post not found%', 'a closed bubble''s posts are unavailable');
reset role;

select * from finish();
rollback;
