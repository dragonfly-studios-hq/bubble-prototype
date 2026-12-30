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
create function tests.post_cards(at timestamptz) returns integer language sql security definer as
  $$ select bubble_private.post_birthday_cards(at) $$;
create function tests.card_count(b uuid) returns bigint language sql security definer as
  $$ select count(*) from bubble_private.bubble_cards where bubble_id = b $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Ana hosts, 2 Ben and 3 Cy are members, 4 Di is outside
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'ben'), (3, 'cy'), (4, 'di')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Ben'), (3, 'Cy'), (4, 'Di')) v(n, name);

select tests.act_as(1);
select public.create_bubble('Fifth Floor', 'the gang', tests.req(1));
reset role;
create temp table made as select id from bubble_private.bubbles where name = 'Fifth Floor';
grant select on made to authenticated;
insert into bubble_private.members (bubble_id, user_id, role) values
  ((select id from made), tests.uid(2), 'member'), ((select id from made), tests.uid(3), 'member');

-- Ben shares his birthday, Cy hides his
select tests.act_as(2);
select public.set_birthday(7, 14);
select tests.act_as(3);
select public.set_birthday(7, 14);
select public.set_birthday(null, null);
reset role;

select is(tests.post_cards('2027-07-13 12:00+00'), 0, 'no card the day before');
select is(tests.post_cards('2027-07-14 08:00+00'), 0, 'no card before 9:00');
select is(tests.post_cards('2027-07-14 09:30+00'), 1, 'one card at 9:00 on the day, for Ben only');
select is(tests.post_cards('2027-07-14 15:00+00'), 0, 'no second card the same day');
select is(tests.card_count((select id from made)), 1::bigint, 'the bubble has one card');

select tests.act_as(3);
select is(jsonb_array_length(public.list_bubble_cards((select id from made))), 1, 'a member sees the card');
select is(public.list_bubble_cards((select id from made)) -> 0 ->> 'kind', 'birthday', 'it is a birthday card');
select is(public.list_bubble_cards((select id from made)) -> 0 -> 'message' ->> 'senderName', 'Fizz', 'it comes from Fizz');
select matches(public.list_bubble_cards((select id from made)) -> 0 -> 'message' ->> 'body', 'Ben.*birthday', 'it names Ben');

select tests.act_as(2);
select is(jsonb_array_length(public.list_bubble_cards((select id from made))), 1, 'the birthday person sees their own card');
select lives_ok($$select public.set_chat_reaction((public.list_bubble_cards((select id from made)) -> 0 -> 'message' ->> 'id')::uuid, '🎉', true)$$, 'and can react to it');

select tests.act_as(3);
select lives_ok($$select public.set_chat_reaction((public.list_bubble_cards((select id from made)) -> 0 -> 'message' ->> 'id')::uuid, 'love', true)$$, 'others can react');
select is(jsonb_array_length(public.list_bubble_cards((select id from made)) -> 0 -> 'message' -> 'reactions'), 2, 'both reactions show');

select tests.act_as(4);
select throws_ilike($$select public.list_bubble_cards((select id from made))$$, '%not found%', 'an outsider sees nothing');
reset role;

select is(tests.post_cards('2028-07-14 10:00+00'), 1, 'a new card the next year');
select is(tests.card_count((select id from made)), 2::bigint, 'two cards in all');

select * from finish();
rollback;
