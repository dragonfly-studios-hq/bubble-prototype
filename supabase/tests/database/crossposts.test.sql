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
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice and 2 Bob are both in Brunch and Hiking. 3 Cara is only in Brunch.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Hiking', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role) values
  ('b0000000-0000-4000-8000-000000000001', tests.uid(1), 'admin'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(2), 'member'),
  ('b0000000-0000-4000-8000-000000000001', tests.uid(3), 'member'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(1), 'admin'),
  ('b0000000-0000-4000-8000-000000000002', tests.uid(2), 'member');

select tests.act_as(1);

select lives_ok($$ select public.create_post('b0000000-0000-4000-8000-000000000001', 'update', 'Trail day', tests.req(1),
  null, null, null, '{}', 'c0000000-0000-4000-8000-000000000001') $$, 'a post can carry a crosspost id');
select lives_ok($$ select public.create_post('b0000000-0000-4000-8000-000000000002', 'update', 'Trail day', tests.req(2),
  null, null, null, '{}', 'c0000000-0000-4000-8000-000000000001') $$, 'and the same id can go to another bubble');

select is((select count(*)::int from jsonb_array_elements((public.list_catch_up(null, null, 20)) -> 'items') x
  where x ->> 'kind' = 'post'), 1, 'both copies are one card in the feed');
select is((select jsonb_array_length(x -> 'copies') from jsonb_array_elements((public.list_catch_up(null, null, 20)) -> 'items') x
  where x ->> 'kind' = 'post'), 2, 'the card has both copies');

select is(public.create_post('b0000000-0000-4000-8000-000000000001', 'update', 'Trail day', tests.req(1),
  null, null, null, '{}', 'c0000000-0000-4000-8000-000000000001') ->> 'body', 'Trail day',
  'retrying a copy with the same request returns the original');
reset role;
select is((select count(*)::int from bubble_private.posts where crosspost_id = 'c0000000-0000-4000-8000-000000000001'), 2,
  'and does not add another');
select tests.act_as(1);

select throws_ok($$ select public.create_post('b0000000-0000-4000-8000-000000000001', 'update', 'Again', tests.req(3),
  null, null, null, '{}', 'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'Choose a post to share.',
  'a bubble can hold only one copy of a crosspost');

select tests.act_as(2);
select throws_ok($$ select public.create_post('b0000000-0000-4000-8000-000000000001', 'update', 'Mine', tests.req(4),
  null, null, null, '{}', 'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'Choose a post to share.',
  'someone else cannot reuse the id');

select lives_ok($$ select public.create_post('b0000000-0000-4000-8000-000000000001', 'update', 'Plain', tests.req(5)) $$,
  'an ordinary post still works without a crosspost id');

select tests.act_as(3);
select is((select jsonb_array_length(x -> 'copies') from jsonb_array_elements((public.list_catch_up(null, null, 20)) -> 'items') x
  where x -> 'copies' -> 0 -> 'post' ->> 'body' = 'Trail day'), 1, 'Cara sees only the copy in the bubble she is in');

select * from finish();
rollback;
