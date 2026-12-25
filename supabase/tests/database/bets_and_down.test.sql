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
create function tests.told(n int, k text) returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications x where user_id = tests.uid(n) and kind = k and bubble_private.notification_visible(x) $$;
create function tests.names(j jsonb) returns text language sql immutable as
  $$ select coalesce(string_agg(x ->> 'displayName', ' ' order by x ->> 'displayName'), '') from jsonb_array_elements(j) x $$;
create table tests.bets (k text primary key, id uuid);
grant all on tests.bets to authenticated;
create function tests.bet(k text) returns uuid language sql stable as $$ select id from tests.bets b where b.k = $1 $$;
create function tests.score(n int) returns int language sql stable security definer as
  $$ select coalesce((select s.n from bubble_private.title_scores(tests.b(), '-infinity', 'infinity') s where key = 'oracle' and user_id = tests.uid($1)), 0) $$;

-- 1 Ana, 2 Bob, who runs the bubble, 3 Cara and 4 Dan are members. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by, question_zone) values (tests.b(), 'Supper', tests.uid(2), 'UTC');
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(), tests.uid(n), case n when 2 then 'admin' else 'member' end, now() - interval '1 year' from generate_series(1, 4) n;

-- Calling it --------------------------------------------------------------------------------------------------------------
select tests.act_as(6);
select throws_ok($$ select public.call_bet(tests.b(), 'Rain', '', 24, tests.req(1)) $$, 'Bubble not found.', 'an outsider can’t call anything');
select throws_ok($$ select public.list_bets(tests.b()) $$, 'Bubble not found.', 'or see bets');
select tests.act_as(1);
select throws_ok($$ select public.call_bet(tests.b(), '  ', '', 24, tests.req(1)) $$, 'Use 1–140 characters for what you’re calling.', 'a bet says something');
select throws_ok($$ select public.call_bet(tests.b(), repeat('x', 141), '', 24, tests.req(1)) $$, 'Use 1–140 characters for what you’re calling.', 'briefly');
select throws_ok($$ select public.call_bet(tests.b(), 'Rain', repeat('x', 81), 24, tests.req(1)) $$, 'Use up to 80 characters for what the loser does.', 'the stake is short too');
select throws_ok($$ select public.call_bet(tests.b(), 'Rain', '', 5, tests.req(1)) $$, 'Choose how long people have to pick a side.', 'only the offered times');
insert into tests.bets select 'late', (public.call_bet(tests.b(), ' Dan will  be late ', 'Loser brings dessert', 24, tests.req(1)) ->> 'id')::uuid;
select is((public.call_bet(tests.b(), 'Dan will be late', 'Loser brings dessert', 24, tests.req(1)) ->> 'id')::uuid, tests.bet('late'), 'a retry is the same bet');
select is(public.get_chat(tests.b()) #>> '{messages,0,body}', 'Dan will be late', 'it is a message in the chat');
select is(jsonb_array_length(public.get_chat(tests.b()) -> 'messages'), 1, 'only one');
select is(public.get_chat(tests.b()) #>> '{messages,0,bet,stake}', 'Loser brings dessert', 'with its stake');
select is(public.get_chat(tests.b()) #>> '{messages,0,bet,mine}', 'yes', 'the caller is on yes');
select throws_ok($$ select public.pick_side(tests.bet('late'), 'no') $$, 'You called it, so you’re on yes.', 'and stays there');
select is(public.send_chat(tests.b(), 'hello', tests.req(2)) -> 'bet', 'null'::jsonb, 'an ordinary message has no bet');
select is(tests.told(3, 'chat'), 1, 'people hear about it as a message');

-- Sides
select tests.act_as(6);
select throws_ok($$ select public.pick_side(tests.bet('late'), 'no') $$, 'Message not found.', 'an outsider can’t pick a side');
select tests.act_as(4);
select throws_ok($$ select public.pick_side(tests.bet('late'), 'maybe') $$, 'Choose yes or no.', 'there are two sides');
select throws_ok($$ select public.settle_bet(tests.bet('late'), 'no') $$, 'Choose a side first.', 'only people in it say how it ended');
select is(tests.names(public.pick_side(tests.bet('late'), 'yes') #> '{bet,yes}'), 'Ana Dan', 'a side is picked');
select is(public.pick_side(tests.bet('late'), 'no') #>> '{bet,mine}', 'no', 'and can change');
select is(public.pick_side(tests.bet('late'), null) #> '{bet,mine}', 'null'::jsonb, 'or be taken back');
select is(tests.names(public.pick_side(tests.bet('late'), 'no') #> '{bet,no}'), 'Dan', 'both sides are open');
select tests.act_as(3);
select is(tests.names(public.pick_side(tests.bet('late'), 'yes') #> '{bet,yes}'), 'Ana Cara', 'everyone sees who is where');

-- Settling needs the other side
select tests.act_as(1);
select throws_ok($$ select public.settle_bet(tests.bet('late'), 'perhaps') $$, 'Choose how it ended.', 'it ends one of three ways');
select is(public.settle_bet(tests.bet('late'), 'yes') #>> '{bet,said,result}', 'yes', 'a winner says so');
select is(public.settle_bet(tests.bet('late'), 'yes') #> '{bet,result}', 'null'::jsonb, 'saying it twice doesn’t settle it');
select is(tests.told(4, 'bet_said'), 1, 'the other side is asked');
select is(tests.told(3, 'bet_said'), 0, 'their own side isn’t');
select tests.act_as(3);
select is(public.settle_bet(tests.bet('late'), 'yes') #> '{bet,result}', 'null'::jsonb, 'their own side can’t agree for the other');
select throws_ok($$ select public.pick_side(tests.bet('late'), 'no') $$, 'This bet is closed. Sides can’t change now.', 'sides are locked once somebody says how it ended');
select tests.act_as(4);
select is(public.settle_bet(tests.bet('late'), 'no') #>> '{bet,disputed}', 'true', 'the other side can disagree');
select is(public.list_bets(tests.b()) #> '{open,0,bet,said}', 'null'::jsonb, 'which leaves it open');
select is(tests.told(4, 'bet_said'), 0, 'with nothing left to agree to');
select is(public.settle_bet(tests.bet('late'), 'yes') #>> '{bet,result}', 'yes', 'giving in settles it');
select is(tests.told(1, 'bet_settled') + tests.told(3, 'bet_settled'), 2, 'and everyone else in it hears');
select is(tests.told(2, 'bet_settled'), 0, 'but nobody else');
select throws_ok($$ select public.settle_bet(tests.bet('late'), 'no') $$, 'This bet is settled.', 'that is final');
select throws_ok($$ select public.pick_side(tests.bet('late'), 'yes') $$, 'This bet is settled.', 'for everyone');
select is(jsonb_array_length(public.list_bets(tests.b()) -> 'settled'), 1, 'it moves to the settled ones');
select is(tests.score(1) + tests.score(3), 2, 'being right counts');
select is(tests.score(4), 0, 'being wrong doesn’t');

-- Nobody took the other side
select tests.act_as(1);
insert into tests.bets select 'solo', (public.call_bet(tests.b(), 'It will rain', '', 1, tests.req(3)) ->> 'id')::uuid;
select is(public.settle_bet(tests.bet('solo'), 'yes') #>> '{bet,result}', 'yes', 'alone, one word settles it');
select is(tests.score(1), 1, 'and it counts for nothing');

-- A day of silence
insert into tests.bets select 'quiet', (public.call_bet(tests.b(), 'Bob brings the dog', '', 168, tests.req(4)) ->> 'id')::uuid;
select tests.act_as(2);
select lives_ok($$ select public.pick_side(tests.bet('quiet'), 'no') $$, 'Bob takes it');
select tests.act_as(1);
select lives_ok($$ select public.settle_bet(tests.bet('quiet'), 'yes') $$, 'Ana says it happened');
reset role;
update bubble_private.bets set said_at = now() - interval '23 hours' where message_id = tests.bet('quiet');
select tests.act_as(2);
select is(public.list_bets(tests.b()) #>> '{open,0,id}', tests.bet('quiet')::text, 'a day hasn’t passed');
reset role;
update bubble_private.bets set said_at = now() - interval '25 hours' where message_id = tests.bet('quiet');
select tests.act_as(2);
select is(public.list_bets(tests.b()) #>> '{settled,0,bet,result}', 'yes', 'after a day of silence it stands');
select throws_ok($$ select public.settle_bet(tests.bet('quiet'), 'no') $$, 'This bet is settled.', 'too late to object');
select is(tests.score(1), 2, 'and it counts');

-- Calling it off
select tests.act_as(1);
insert into tests.bets select 'off', (public.call_bet(tests.b(), 'Cara cooks', '', 24, tests.req(5)) ->> 'id')::uuid;
select tests.act_as(2);
select lives_ok($$ select public.pick_side(tests.bet('off'), 'no') $$, 'Bob takes that too');
select is(public.settle_bet(tests.bet('off'), 'off') #>> '{bet,said,result}', 'off', 'calling it off is asked too');
select tests.act_as(1);
select is(public.settle_bet(tests.bet('off'), 'off') #>> '{bet,result}', 'off', 'and needs both sides');
select is(tests.score(1), 2, 'nobody was right');

-- Time runs out, and a block
insert into tests.bets select 'shut', (public.call_bet(tests.b(), 'Dan sings', '', 1, tests.req(6)) ->> 'id')::uuid;
reset role;
update bubble_private.bets set closes_at = now() - interval '1 minute' where message_id = tests.bet('shut');
select tests.act_as(4);
select throws_ok($$ select public.pick_side(tests.bet('shut'), 'no') $$, 'This bet is closed. Sides can’t change now.', 'after the time, sides are closed');
select lives_ok($$ select public.set_block(tests.uid(1), true) $$, 'Dan blocks Ana');
select throws_ok($$ select public.settle_bet(tests.bet('shut'), 'no') $$, 'Message not found.', 'and no longer sees what she called');
select is(jsonb_array_length(public.list_bets(tests.b()) -> 'open'), 0, 'anywhere');
select tests.act_as(3);
select is(tests.names(public.list_bets(tests.b()) #> '{settled,2,bet,no}'), 'Dan', 'others still see both sides');
select tests.act_as(4);
select lives_ok($$ select public.set_block(tests.uid(1), false) $$, 'and unblocks her');

-- Deleting the message takes the bet with it.
select tests.act_as(1);
select lives_ok($$ select public.delete_chat_message(tests.bet('shut')) $$, 'the caller can delete it');
select is(jsonb_array_length(public.list_bets(tests.b()) -> 'open'), 0, 'and it is gone');

-- Down tonight --------------------------------------------------------------------------------------------------------------
select tests.act_as(6);
select throws_ok($$ select public.set_down(tests.b(), true) $$, 'Bubble not found.', 'an outsider can’t be down');
select throws_ok($$ select public.get_down(tests.b()) $$, 'Bubble not found.', 'or look');
select tests.act_as(1);
select is(public.get_down(tests.b()) ->> 'on', 'false', 'nobody is down by default');
select is(public.set_down(tests.b(), true) ->> 'on', 'true', 'Ana is');
select is(jsonb_array_length(public.get_down(tests.b()) -> 'people'), 0, 'alone so far');
select ok((public.get_down(tests.b()) ->> 'until')::timestamptz between now() and now() + interval '1 day', 'until five in the morning');
select tests.act_as(2);
select is(public.get_down(tests.b()) - 'until', '{"on": false, "people": []}'::jsonb, 'nobody can tell');
select is(tests.told(2, 'down') + tests.told(3, 'down'), 0, 'or hears');
select is(tests.names(public.set_down(tests.b(), true) -> 'people'), 'Ana', 'until they are down too');
select is(tests.told(1, 'down'), 1, 'then Ana hears');
select is(tests.told(2, 'down'), 0, 'Bob can see for himself');
select tests.act_as(3);
select is(jsonb_array_length(public.get_down(tests.b()) -> 'people'), 0, 'Cara still can’t tell');
select is(public.set_down(tests.b(), true) #>> '{people,0,displayName}', 'Ana', 'then she can');
select lives_ok($$ select public.set_down(tests.b(), true) $$, 'saying it twice is fine');
select is(tests.told(1, 'down'), 1, 'and Ana isn’t told again');
select tests.act_as(1);
select is(public.set_down(tests.b(), false) -> 'people', '[]'::jsonb, 'taking it back hides the others');
select tests.act_as(2);
select is(tests.names(public.get_down(tests.b()) -> 'people'), 'Cara', 'and her');
select tests.act_as(3);
select lives_ok($$ select public.set_block(tests.uid(2), true) $$, 'a block');
select is(public.get_down(tests.b()) -> 'people', '[]'::jsonb, 'hides people from each other');
reset role;
update bubble_private.downs set night = night - 1;
select tests.act_as(2);
select is(public.get_down(tests.b()) ->> 'on', 'false', 'the next day it is forgotten');
select is(tests.told(1, 'down'), 0, 'and so is the alert');

select tests.act_as(1);
select throws_ok($$ select count(*) from bubble_private.downs $$, '42501', null, 'the tables can’t be read');
reset role;
select ok(not has_function_privilege('anon', 'public.set_down(uuid, boolean, text)', 'execute')
  and not has_function_privilege('anon', 'public.call_bet(uuid, text, text, integer, uuid)', 'execute'), 'signing in is required');
select * from finish();
rollback;
