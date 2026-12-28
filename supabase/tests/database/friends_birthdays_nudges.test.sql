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
create function tests.req(n int) returns uuid language sql immutable as $$ select ('c0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;

-- 1 Ana runs the bubble, 2 Bob and 3 Cara are members. 4 Dan and 5 Eve are not.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by, question_zone) values (tests.b(), 'Supper', tests.uid(1), 'America/New_York');
insert into bubble_private.members (bubble_id, user_id, role)
  select tests.b(), tests.uid(n), case n when 1 then 'admin' else 'member' end from generate_series(1, 3) n;
grant select on bubble_private.referrals, bubble_private.notifications, bubble_private.invitations to authenticated;
create table tests.kv (k text primary key, v text);
grant all on tests.kv to authenticated;

-- Bringing a friend in ------------------------------------------------------------------------------------------------
select tests.act_as(4);
select throws_ilike($$ select public.suggest_friend(tests.b(), 'Sam', '', tests.req(1)) $$, '%not found%', 'someone outside cannot suggest anyone');
select tests.act_as(2);
select throws_ok($$ select public.suggest_friend(tests.b(), ' ', '', tests.req(1)) $$, 'Use 1–60 characters for their name.');
select is(public.suggest_friend(tests.b(), 'Dan', 'Best jokes', tests.req(1)) -> 0 ->> 'status', 'pending', 'a member suggests a friend');
select is(jsonb_array_length(public.suggest_friend(tests.b(), 'Dan', 'Best jokes', tests.req(1))), 1, 'once, even when it is sent again');
reset role;
insert into tests.kv select 'ref', id::text from bubble_private.referrals;
select is((select string_agg(user_id::text, ',') from bubble_private.notifications where kind = 'suggested'), tests.uid(1)::text, 'the host hears about it');
select tests.act_as(2);
select throws_ilike($$ select public.friend_link((select v::uuid from tests.kv where k = 'ref')) $$, '%No referral available%', 'there is no link before a host says yes');
select tests.act_as(3);
select is(public.list_suggestions(tests.b()), '[]'::jsonb, 'other members do not see it');
select tests.act_as(1);
select is(public.get_account() -> 'bubbles' -> 0 -> 'referrals' -> 0 ->> 'name', 'Dan', 'the host sees who');
select is(public.get_account() -> 'bubbles' -> 0 -> 'referrals' -> 0 ->> 'why', 'Best jokes', 'and why');
select is(public.review_referral((select v::uuid from tests.kv where k = 'ref'), 'approve') ->> 'status', 'approved', 'and says yes');
reset role;
select is((select string_agg(user_id::text, ',') from bubble_private.notifications where kind = 'suggestion_yes'), tests.uid(2)::text, 'which whoever asked hears about');
select tests.act_as(2);
select is(public.list_suggestions(tests.b()) -> 0 -> 'canSend', 'true'::jsonb, 'they can send the link');
select tests.act_as(3);
select throws_ilike($$ select public.friend_link((select v::uuid from tests.kv where k = 'ref')) $$, '%No referral available%', 'nobody else can');
select tests.act_as(2);
insert into tests.kv select 'old', public.friend_link((select v::uuid from tests.kv where k = 'ref')) ->> 'token';
insert into tests.kv select 'new', public.friend_link((select v::uuid from tests.kv where k = 'ref')) ->> 'token';
select tests.act_as(4);
select throws_ilike($$ select public.join_with_link((select v from tests.kv where k = 'old')) $$, '%invitation%', 'a new link ends the last one');
select lives_ok($$ select public.join_with_link((select v from tests.kv where k = 'new')) $$, 'the friend joins with the link');
select is(public.get_person(tests.uid(4)) -> 'broughtBy' -> 0 ->> 'name', 'Bob', 'their page says who brought them');
reset role;
select is(bubble_private.brought_by(tests.b(), tests.uid(4)), 'Bob', 'they came with whoever suggested them');
select tests.act_as(2);
select is(public.list_suggestions(tests.b()) -> 0 ->> 'status', 'joined', 'and the suggestion says so');
select throws_ilike($$ select public.friend_link((select v::uuid from tests.kv where k = 'ref')) $$, '%already a member%', 'so there is no other link');

-- Birthdays ---------------------------------------------------------------------------------------------------------------
select tests.act_as(2);
select throws_ok($$ select public.set_birthday(2, 30) $$, 'Choose a real day.');
select is(public.set_birthday(2, 29) ->> 'day', '29', 'a birthday is a month and a day');
select tests.act_as(3);
select is(public.get_person(tests.uid(2)) -> 'birthday' ->> 'month', '2', 'people in the same bubble see it');
reset role;
select is(bubble_private.enqueue_birthdays('2027-02-27 14:00Z'), 0, 'nobody is told at 9 in the morning');
select is(bubble_private.enqueue_birthdays('2027-02-27 15:30Z'), 3, 'the bubble hears the day before, on the 27th when there is no 29th');
select bubble_private.enqueue_birthdays('2027-02-27 15:35Z');
select is((select count(*)::int from bubble_private.notifications where kind = 'birthday'), 3, 'only once');
select is(bubble_private.enqueue_birthdays('2028-02-27 15:30Z'), 0, 'in a leap year not on the 27th');
select is(bubble_private.enqueue_birthdays('2028-02-28 15:30Z'), 3, 'but on the 28th');
select is((select count(*)::int from bubble_private.notifications where kind = 'birthday' and user_id = tests.uid(2)), 0, 'and never the person themself');
select tests.act_as(2);
select is(public.set_birthday(null, null), null, 'it can be taken off');

-- Reminders ---------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.set_nudge('Buy a cake', now() - interval '1 hour', tests.req(2)) $$, 'Choose a time in the next year.');
select is(public.set_nudge('Buy a cake', now() + interval '1 hour', tests.req(3)) -> 0 ->> 'words', 'Buy a cake', 'you can ask to be reminded');
select tests.act_as(3);
select is(public.list_nudges(), '[]'::jsonb, 'only you see it');
reset role;
select is(bubble_private.send_nudges(now()), 0, 'not before its time');
select is(bubble_private.send_nudges(now() + interval '61 minutes'), 1, 'then once');
select is(bubble_private.send_nudges(now() + interval '62 minutes'), 0, 'and not again');
select is((select detail from bubble_private.notifications where kind = 'nudge'), 'Buy a cake', 'in your words');

select * from finish();
rollback;
