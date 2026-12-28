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
create function tests.said(b int, t text) returns uuid language sql stable security definer as
  $$ select id from bubble_private.chat_messages where bubble_id = tests.b(b) and body = t $$;

-- 1 Ana is in both bubbles, 2 Bob runs them, 3 Cara is only in the first. 4 Dan is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(1), 'Supper', tests.uid(2)), (tests.b(2), 'Climbing', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(b), tests.uid(n), case n when 2 then 'admin' else 'member' end, now() - interval '9 days'
  from (values (1, 1), (1, 2), (1, 3), (2, 1), (2, 2)) v(b, n);

create function tests.told(n int, k text) returns bigint language sql stable security definer as
  $$ select count(*) from bubble_private.notifications where user_id = tests.uid(n) and kind = k $$;

select tests.act_as(2);
select is(public.create_event(tests.b(1), 'Dinner at Lucali', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(1), p_place => 'Lucali') ->> 'title', 'Dinner at Lucali', 'a plan is made');
select public.create_event(tests.b(1), 'Dinner at Lucali', 'in_person', 'UTC', '19:00', array[current_date + 3], tests.req(1), p_place => 'Lucali');
select is((public.get_chat(tests.b(1)) ->> 'unread')::int, 0, 'the host has seen it');
select tests.act_as(1);
select is(jsonb_array_length(public.get_chat(tests.b(1)) -> 'messages'), 1, 'it is one card in the chat, even after a retry');
select is(public.get_chat(tests.b(1)) #>> '{messages,0,plan,title}', 'Dinner at Lucali', 'the card is the plan');
select is(public.get_chat(tests.b(1)) #>> '{messages,0,senderName}', 'Bob', 'from its host');
select is(tests.told(1, 'event_created'), 1::bigint, 'people hear about the plan');
select is(tests.told(1, 'chat'), 0::bigint, 'and only once');
select public.set_rsvp((public.get_chat(tests.b(1)) #>> '{messages,0,plan,id}')::uuid, 'yes');
select is(public.get_chat(tests.b(1)) #>> '{messages,0,plan,myResponse}', 'yes', 'the card shows my answer');
select tests.act_as(3);
select is(public.get_chat(tests.b(1)) #>> '{messages,0,plan,myResponse}', null, 'and nobody else’s as theirs');
select is(public.get_chat(tests.b(1)) #>> '{messages,0,plan,counts,yes}', '1', 'and how many are going');
select throws_ok($$ select public.delete_chat_message(tests.said(1, 'Dinner at Lucali')) $$, 'Only the author or a bubble admin can delete a message.');
select tests.act_as(2);
select public.delete_chat_message(tests.said(1, 'Dinner at Lucali'));
select is(jsonb_array_length(public.list_upcoming_plans() -> 'items'), 1, 'taking the card out of the chat keeps the plan');
select public.create_event(tests.b(1), 'Run club', 'in_person', 'UTC', '08:00', array[current_date + 4], tests.req(2), p_place => 'The park', p_repeat => 'weekly', p_count => 3);
select is(jsonb_array_length(public.get_chat(tests.b(1)) -> 'messages'), 1, 'a plan that repeats is one card');
select is(public.create_event(tests.b(2), 'Boulders', 'in_person', 'UTC', '19:00', array[current_date + 5, current_date + 6], tests.req(3), p_place => 'Movement', p_poll_closes => now() + interval '1 day') ->> 'status', 'proposed', 'a plan can start as a vote');
select is(public.get_chat(tests.b(2)) #>> '{messages,0,plan,status}', 'proposed', 'and its card says so');

-- Private replies.
select tests.act_as(1);
select public.send_chat(tests.b(1), 'who has my good pan', tests.req(4));
select public.send_chat(tests.b(2), 'only climbers know', tests.req(5));
select tests.act_as(3);
select is(public.send_dm(tests.uid(1), 'it is me', tests.req(6), p_source_chat => tests.said(1, 'who has my good pan')) #>> '{message,source,excerpt}', 'who has my good pan', 'a chat message is answered privately');
select throws_ok($$ select public.send_dm(tests.uid(2), 'hm', tests.req(7), p_source_chat => tests.said(1, 'who has my good pan')) $$, 'Choose a message written by this person.');
select throws_ok($$ select public.send_dm(tests.uid(1), 'hm', tests.req(8), p_source_chat => tests.said(2, 'only climbers know')) $$, 'Message not found.');
select throws_ok($$ select public.send_dm(tests.uid(1), 'hm', tests.req(9), p_source_post => tests.b(1), p_source_chat => tests.said(1, 'who has my good pan')) $$, 'Choose one post or reply to answer.');
select tests.act_as(1);
select public.delete_chat_message(tests.said(1, 'who has my good pan'));
select is(public.get_dm(tests.uid(3)) #>> '{messages,0,source,available}', 'false', 'the quote goes when the message does');
select is(has_function_privilege('anon', 'public.send_dm(uuid, text, uuid, uuid, uuid, uuid[], uuid)', 'execute'), false, 'signed-out people send nothing');

select * from finish();
rollback;
