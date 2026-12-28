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
create function tests.m(n int) returns uuid language sql immutable as $$ select ('c0000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.told(n int) returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications where user_id = tests.uid(n) and kind = 'lore' $$;
create function tests.lore(t text) returns uuid language sql stable security definer as
  $$ select l.id from bubble_private.lore l left join bubble_private.chat_messages c on c.id = l.chat_message_id where coalesce(l.body, c.body) = t $$;
create function tests.texts() returns text language sql as
  $$ select string_agg(x ->> 'text', '|') from jsonb_array_elements(public.list_lore(tests.b()) -> 'items') x $$;

-- 1 Ana, 2 Bob, who runs the bubble, 3 Cara and 4 Dan are members; Dan joined today. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(), tests.uid(n), case n when 2 then 'admin' else 'member' end, now() - case n when 4 then interval '0' else interval '9 days' end from generate_series(1, 4) n;
insert into bubble_private.chat_messages (id, bubble_id, seq, sender_id, body, created_at)
  values (tests.m(1), tests.b(), 1, tests.uid(3), 'I’ll be there in five.', now() - interval '3 days'),
    (tests.m(2), tests.b(), 2, tests.uid(1), 'Soup is a drink', now() - interval '2 days');

select tests.act_as(6);
select throws_ok($$ select public.keep_as_lore(tests.m(1)) $$, 'Message not found.');
select throws_ok($$ select public.list_lore(tests.b()) $$, 'Bubble not found.');
select throws_ok($$ select public.write_lore(tests.b(), 'x', null, '', tests.req(1)) $$, 'Bubble not found.');
select throws_ok($$ select * from bubble_private.lore $$, '42501');
select is(has_function_privilege('anon', 'public.list_lore(uuid, timestamptz, uuid, integer)', 'execute'), false, 'signed-out people read no Lore');

select tests.act_as(4);
select throws_ok($$ select public.keep_as_lore(tests.m(1)) $$, 'Message not found.', 'you can only keep what you can read');
select tests.act_as(1);
select throws_ok($$ select public.keep_as_lore(tests.m(1), repeat('x', 121)) $$, 'Use up to 120 characters for the story.');
select is(public.keep_as_lore(tests.m(1), ' She arrived 94   minutes later ') ->> 'context', 'She arrived 94 minutes later', 'a message is kept with its story');
select is(public.keep_as_lore(tests.m(1), 'again') ->> 'context', 'She arrived 94 minutes later', 'keeping it twice changes nothing');
select is(public.get_chat(tests.b()) -> 'messages' -> 1 ->> 'lore', 'true', 'the chat knows');
select is(public.get_chat(tests.b()) -> 'messages' -> 0 ->> 'lore', 'false', 'and knows what isn’t');
select is(array[tests.told(3), tests.told(1), tests.told(2)], array[1, 0, 0], 'whoever said it hears, and nobody else');
select public.keep_as_lore(tests.m(2));
select is(tests.told(1), 0, 'keeping your own words tells nobody');

select throws_ok($$ select public.write_lore(tests.b(), ' ', null, '', tests.req(1)) $$, 'Use 1–280 characters for Lore.');
select throws_ok($$ select public.write_lore(tests.b(), 'x', tests.uid(6), '', tests.req(1)) $$, 'Choose someone in this bubble.');
select is(public.write_lore(tests.b(), 'The Lisbon incident', null, 'We don’t talk about it', tests.req(1)) -> 'saidBy', 'null'::jsonb, 'some Lore was never said by anyone');
select public.write_lore(tests.b(), 'The Lisbon incident', null, 'We don’t talk about it', tests.req(1));
select is(tests.texts(), 'The Lisbon incident|Soup is a drink|I’ll be there in five.', 'newest first, and a retry adds it once');
select throws_ok($$ select public.list_lore(tests.b(), now()) $$, 'Use a cursor from the previous page.');
select is(jsonb_array_length(public.list_lore(tests.b(), p_limit => 2) -> 'items'), 2, 'it comes in pages');
select is((select public.list_lore(tests.b(), (c ->> 'createdAt')::timestamptz, (c ->> 'id')::uuid, 2) -> 'items' -> 0 ->> 'text'
  from (select public.list_lore(tests.b(), p_limit => 2) -> 'nextCursor' c) x), 'I’ll be there in five.', 'the next page carries on');

select tests.act_as(4);
select is(tests.texts(), 'The Lisbon incident|Soup is a drink|I’ll be there in five.', 'someone who joined later reads all of it');
select throws_ok($$ select public.remove_lore(tests.lore('Soup is a drink')) $$, 'Only a bubble admin, whoever kept it or whoever said it can remove Lore.');
select tests.act_as(6);
select throws_ok($$ select public.remove_lore(tests.lore('Soup is a drink')) $$, 'Lore not found.');
select tests.act_as(3);
select public.remove_lore(tests.lore('I’ll be there in five.'));
select is(tests.texts(), 'The Lisbon incident|Soup is a drink', 'whoever said it can take it back');
select is((select count(*)::int from jsonb_array_elements(public.list_notifications() -> 'items') i where i ->> 'kind' = 'lore'), 0, 'and the alert goes with it');

-- Blocks and deleting ---------------------------------------------------------------------------------------------------------
reset role;
insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(3), tests.uid(1));
select tests.act_as(3);
select is(tests.texts(), null, 'nothing from or kept by someone you blocked');
select tests.act_as(2);
select is(tests.texts(), 'The Lisbon incident|Soup is a drink', 'others still see it');
select public.delete_chat_message(tests.m(2));
select is(tests.texts(), 'The Lisbon incident', 'deleting a message deletes its Lore');
select public.remove_lore(tests.lore('The Lisbon incident'));
select is(tests.texts(), null, 'hosts can remove any of it');
reset role;

select * from finish();
rollback;
