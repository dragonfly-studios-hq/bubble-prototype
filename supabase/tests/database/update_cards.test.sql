begin;
select no_plan();

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.uid(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.b(n int) returns uuid language sql immutable as $$ select ('b0000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.pic(n int) returns uuid language sql immutable as $$ select ('d0000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.post(b int, t text) returns uuid language sql stable security definer as
  $$ select p.id from bubble_private.posts p join bubble_private.activities a on a.post_id = p.id where p.bubble_id = tests.b(b) and a.title = t $$;
create function tests.said(b int, t text) returns uuid language sql stable security definer as
  $$ select id from bubble_private.chat_messages where bubble_id = tests.b(b) and body = t $$;
create function tests.listed(b int) returns text language sql stable security definer as
  $$ select string_agg(category || ':' || title, '|' order by category, title) from bubble_private.list_items where bubble_id = tests.b(b) $$;
create function tests.takes(b int, t text) returns jsonb language sql stable as
  $$ select e -> 'takes' from jsonb_array_elements(public.get_list(tests.b(b))) e where e ->> 'title' = t $$;

-- 1 Ana is in both bubbles, 2 Bob runs them, 3 Cara is only in the first. 4 Dan is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(1), 'Supper', tests.uid(2)), (tests.b(2), 'Climbing', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(b), tests.uid(n), case n when 2 then 'admin' else 'member' end, now() - interval '9 days'
  from (values (1, 1), (1, 2), (1, 3), (2, 1), (2, 2)) v(b, n);
insert into bubble_private.media_objects (id, owner_id, bubble_id, content_type, byte_size, state)
  values (tests.pic(1), tests.uid(1), tests.b(1), 'image/jpeg', 10, 'ready'), (tests.pic(2), tests.uid(1), tests.b(2), 'image/jpeg', 10, 'ready');

select tests.act_as(4);
select throws_ok($$ select public.share_update(tests.b(1), tests.req(1), 'read', 'Dune') $$, 'Bubble not found.');
select throws_ok($$ select public.get_list(tests.b(1)) $$, 'Bubble not found.');
select is(has_function_privilege('anon', 'public.share_update(uuid, uuid, text, text, text, smallint, uuid[], uuid)', 'execute'), false, 'signed-out people make no cards');

select tests.act_as(1);
select throws_ok($$ select public.share_update(tests.b(1), tests.req(1), 'ask', 'Dune?') $$, 'Choose what you did.');
select is(public.share_update(tests.b(1), tests.req(1), 'read', ' Dune ', 'Sand everywhere', 5::smallint, array[tests.pic(1)]) -> 'update' ->> 'title', 'Dune', 'a card is made');
select public.share_update(tests.b(1), tests.req(1), 'read', ' Dune ', 'Sand everywhere', 5::smallint, array[tests.pic(1)]);
select tests.act_as(3);
select is(jsonb_array_length(public.get_chat(tests.b(1)) -> 'messages'), 1, 'a retry makes one card');
select is(public.get_chat(tests.b(1)) -> 'messages' -> 0 -> 'update' ->> 'type', 'read', 'everyone in the chat sees it');
select is(public.get_chat(tests.b(1)) -> 'messages' -> 0 -> 'update' ->> 'rating', '5', 'with its rating');
select is(jsonb_array_length(public.get_chat(tests.b(1)) -> 'messages' -> 0 -> 'update' -> 'attachments'), 1, 'and its photo');
select is(tests.takes(1, 'Dune') -> 0 ->> 'body', 'Sand everywhere', 'the List has what was said');
select is(tests.takes(1, 'Dune') -> 0 ->> 'rating', '5', 'how it was rated');
select is(jsonb_array_length(tests.takes(1, 'Dune') -> 0 -> 'attachments'), 1, 'and the photo');
select is(public.list_albums(tests.b(1)), '[]'::jsonb, 'which is in no album');
select is(jsonb_array_length(public.list_feed(tests.b(1)) -> 'items'), 1, 'and the card is in The Tea');

select tests.act_as(1);
select public.share_update(tests.b(1), tests.req(2), 'cooked', 'Dumplings');
select public.share_update(tests.b(1), tests.req(3), 'ran', '5k');
select public.share_update(tests.b(1), tests.req(4), 'tried', 'Pottery', '', 4::smallint);
select is(tests.listed(1), 'books:Dune|food:Dumplings|other:Pottery', 'each lands in its own ranking, and a run without a rating stays off');

select tests.act_as(3);
select public.share_update(tests.b(1), tests.req(8), 'read', 'dune', 'Too long', 2::smallint);
select is(tests.listed(1), 'books:Dune|food:Dumplings|other:Pottery', 'a second card about the same thing adds no second line');
select is((select string_agg(e -> 'by' ->> 'displayName', ',') from jsonb_array_elements(tests.takes(1, 'Dune')) e), 'Cara,Ana', 'it joins the first, newest first');
select is(tests.takes(1, 'Dumplings') -> 0 ->> 'rating', null, 'a card needs no rating');
select public.set_block(tests.uid(1), true);
select is(tests.takes(1, 'Dune'), null, 'what someone you blocked added is gone');
select public.set_block(tests.uid(1), false);
select throws_ok($$ select public.share_update(tests.b(1), tests.req(5), p_from => tests.post(1, 'Dune')) $$, 'Only the author can share this.');
select tests.act_as(2);
select throws_ok($$ select public.share_update(tests.b(2), tests.req(5), p_from => tests.post(1, 'Dune')) $$, 'Only the author can share this.', 'an admin can’t either');
select tests.act_as(1);
select throws_ok($$ select public.share_update(tests.b(1), tests.req(5), p_from => tests.post(1, 'Dune')) $$, 'Choose a bubble that doesn’t have it yet.');
select is(public.share_update(tests.b(2), tests.req(6), p_media => array[tests.pic(2)], p_from => tests.post(1, 'Dune')) -> 'update' ->> 'body', 'Sand everywhere', 'its author can share it on');
select throws_ok($$ select public.share_update(tests.b(2), tests.req(7), p_from => tests.post(1, 'Dune')) $$, 'Choose a bubble that doesn’t have it yet.', 'once');
select is(tests.listed(2), 'books:Dune', 'and it joins that List too');

select public.delete_chat_message(tests.said(1, 'Dune'));
select is(tests.post(1, 'Dune'), null, 'deleting the card takes the post with it');
select is(jsonb_array_length(tests.takes(1, 'Dune')), 1, 'and what was said on the List');
select isnt(tests.post(2, 'Dune'), null, 'but not the copy in the other bubble');
select public.delete_post(tests.post(2, 'Dune'));
select is(tests.said(2, 'Dune'), null, 'and the other way round');

select * from finish();
rollback;
