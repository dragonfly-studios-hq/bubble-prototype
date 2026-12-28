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
create function tests.b(n int) returns uuid language sql immutable as $$ select ('b0000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.req(n int) returns uuid language sql immutable as $$ select ('10000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.told(n int, k text) returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications x where user_id = tests.uid(n) and kind = k and bubble_private.notification_visible(x) $$;
create function tests.ask() returns uuid language sql stable security definer as
  $$ select id from bubble_private.merge_asks order by created_at desc limit 1 $$;
create function tests.m() returns uuid language sql stable security definer as $$ select bubble_id from bubble_private.merges order by pops_at desc limit 1 $$;
create function tests.joined() returns int language sql stable security definer as
  $$ select count(*)::int from bubble_private.notifications where kind = 'member_joined' and bubble_id = tests.m() $$;
create function tests.today() returns date language sql stable as $$ select ((now() at time zone 'UTC') - interval '5 hours')::date $$;
create function tests.names(j jsonb) returns text language sql immutable as
  $$ select coalesce(string_agg(x ->> 'displayName', ' ' order by x ->> 'displayName'), '') from jsonb_array_elements(j) x $$;

-- Supper: 1 Ana runs it, with 2 Bob and 3 Cara. Climbing: 4 Dan runs it, with 5 Eve and 3 Cara. 6 Fay is outside.
-- Ana and Dan know each other from Work, which Ana runs too.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (5, 'eve'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (5, 'Eve'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by, question_zone, theme) values
  (tests.b(1), 'Supper', tests.uid(1), 'UTC', 'moss'), (tests.b(2), 'The Very Long Named Climbing Society Of The North', tests.uid(4), 'UTC', null), (tests.b(3), 'Work', tests.uid(1), 'UTC', null);
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(b), tests.uid(u), r, now() - interval '1 year' from (values (1, 1, 'admin'), (1, 2, 'member'), (1, 3, 'member'),
    (2, 4, 'admin'), (2, 5, 'member'), (2, 3, 'member'), (3, 1, 'admin'), (3, 4, 'member')) v(b, u, r);

-- Asking --------------------------------------------------------------------------------------------------------------------
select tests.act_as(2);
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(3), tests.today(), '', 'UTC', tests.req(1)) $$, 'Only a bubble admin can start a merge.', 'a member can’t');
select tests.act_as(6);
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today(), '', 'UTC', tests.req(1)) $$, 'Bubble not found.', 'an outsider finds nothing');
select tests.act_as(1);
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(6), tests.today(), '', 'UTC', tests.req(1)) $$, 'Person not found.', 'only someone you know');
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today() - 1, '', 'UTC', tests.req(1)) $$, 'Choose a night in the next 30 days.', 'not yesterday');
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today() + 31, '', 'UTC', tests.req(1)) $$, 'Choose a night in the next 30 days.', 'not next year');
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today(), repeat('x', 141), 'UTC', tests.req(1)) $$, 'Use up to 140 characters to say why.', 'keep it short');
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today(), '', 'Mars', tests.req(1)) $$, 'Choose a time zone.', 'on this planet');
select ok(public.ask_merge(tests.b(1), tests.uid(4), tests.today() + 2, 'You climb, we eat', 'UTC', tests.req(1)) ? 'id', 'Ana asks Dan');
select is(public.ask_merge(tests.b(1), tests.uid(4), tests.today() + 2, 'You climb, we eat', 'UTC', tests.req(1)) ->> 'id', tests.ask()::text, 'a retry is the same ask');
select is(public.list_merges() #>> '{sent,0,to,displayName}', 'Dan', 'Ana sees it waiting');
select is(tests.told(4, 'merge_ask'), 1, 'Dan hears');
select tests.act_as(5);
select is(public.list_merges() -> 'asks', '[]'::jsonb, 'nobody else does');
select throws_ok($$ select public.answer_merge(tests.ask(), tests.b(2)) $$, 'That merge is no longer available.', 'or can answer');
select tests.act_as(4);
select is(public.list_merges() #>> '{asks,0,bubble,name}', 'Supper', 'Dan sees who is asking');
select is(public.list_merges() #>> '{asks,0,words}', 'You climb, we eat', 'and why');
select throws_ok($$ select public.answer_merge(tests.ask(), tests.b(3)) $$, 'Choose one of your own bubbles.', 'he can’t bring one he doesn’t run');

-- No, then changing plans
select is(public.answer_merge(tests.ask()), null, 'he can say no');
select is(public.list_merges() -> 'asks', '[]'::jsonb, 'and it is gone');
select tests.act_as(1);
select is(public.list_merges() #>> '{sent,0,declined}', 'true', 'Ana sees that he can’t');
select lives_ok($$ select public.withdraw_merge(tests.ask()) $$, 'and clears it');
select is(public.list_merges() -> 'sent', '[]'::jsonb, 'away');
select lives_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today() + 1, '', 'UTC', tests.req(2)) $$, 'she asks again');
select lives_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today(), 'Tonight?', 'UTC', tests.req(3)) $$, 'and moves it');
select is(jsonb_array_length(public.list_merges() -> 'sent'), 1, 'which replaces the first');

-- Yes
select tests.act_as(4);
select ok(public.answer_merge(tests.ask(), tests.b(2)) ? 'bubbleId', 'Dan brings Climbing');
select throws_ok($$ select public.answer_merge(tests.ask(), tests.b(2)) $$, 'That merge is no longer available.', 'once');
select is((select b ->> 'name' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'id' = tests.m()::text),
  'Supper × The Very Long Named Climbing', 'the merged bubble is one of his now');
select is((select b #>> '{merge,from,0}' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'id' = tests.m()::text), 'Supper', 'and says it is a merge');
select is((select b #>> '{merge,other,theme}' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'id' = tests.m()::text),
  (select b #>> '{look,theme}' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'id' = tests.b(2)::text), 'with his bubble’s look as the other half');
select ok((select b #> '{merge,other}' ? 'nameStyle' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'id' = tests.m()::text), 'in full');
select is((select b -> 'merge' from jsonb_array_elements(public.get_account() -> 'bubbles') b where b ->> 'id' = tests.b(2)::text), 'null'::jsonb, 'his own isn’t');
select is((public.get_account() ->> 'hosting')::int, 1, 'it doesn’t use up a host seat');
select is(tests.told(1, 'merge_yes'), 1, 'Ana hears');
select is(tests.told(2, 'merge_on') + tests.told(5, 'merge_on'), 2, 'and so do both bubbles');
select is(tests.told(3, 'merge_on'), 1, 'Cara, in both, once');
select is(tests.told(1, 'merge_on') + tests.told(4, 'merge_on'), 0, 'the hosts aren’t asked again');
select tests.act_as(1);
select throws_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today() + 3, '', 'UTC', tests.req(4)) $$, 'One merge at a time. This bubble already has one coming up.', 'one at a time');

-- Everyone chooses for themselves
select tests.act_as(5);
select throws_ok($$ select public.get_chat(tests.m()) $$, 'Bubble not found.', 'Eve isn’t in it yet');
select is(public.list_merges() #>> '{offers,0,theirs,name}', 'Supper', 'she is asked');
select is(public.list_merges() #>> '{offers,0,going}', '2', 'and told how many are coming');
select lives_ok($$ select public.join_merge(tests.m(), true) $$, 'she is in');
select is(public.list_merges() -> 'offers', '[]'::jsonb, 'and not asked again');
select lives_ok($$ select public.send_chat(tests.m(), 'hi supper', tests.req(5)) $$, 'and can talk');
select throws_ok($$ select public.join_merge(tests.m(), false) $$, 'Use leave to remove yourself.', 'leaving is leaving');
select tests.act_as(2);
select lives_ok($$ select public.join_merge(tests.m(), true) $$, 'Bob is in');
select lives_ok($$ select public.send_dm(tests.uid(5), 'hello', tests.req(6)) $$, 'and can message Eve');
select is(tests.joined(), 0, 'without an alert each time');
select tests.act_as(3);
select lives_ok($$ select public.join_merge(tests.m(), false) $$, 'Cara isn’t');
select is(public.list_merges() -> 'offers', '[]'::jsonb, 'and that is that');
select throws_ok($$ select public.get_chat(tests.m()) $$, 'Bubble not found.', 'so she stays out');
select tests.act_as(6);
select throws_ok($$ select public.join_merge(tests.m(), true) $$, 'That merge is no longer available.', 'an outsider can’t come');
select throws_ok($$ select public.get_merge(tests.m()) $$, 'That merge is not available.', 'or look');
select tests.act_as(1);
select throws_ok($$ select public.create_invite_link(tests.m()) $$, 'Only the two bubbles in a merge can come to it.', 'nobody else can be invited');
select throws_ok($$ select public.refer(tests.m(), 'x@example.test') $$, 'Only the two bubbles in a merge can come to it.', 'or suggested');
select throws_ok($$ select public.get_merge(tests.m()) $$, 'That merge is not available.', 'there is nothing to look back on yet');
select is((select count(*)::int from jsonb_array_elements(public.list_questions('UTC')) q where q ->> 'bubbleId' = tests.m()::text), 0, 'a merge has no daily question');
select lives_ok($$ select public.list_sundays('UTC') $$, 'or Sundays');
reset role;
select is((select season_anchor from bubble_private.bubbles where id = tests.m()), null, 'or seasons');
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state)
  values ('d0000000-0000-4000-8000-000000000001', tests.m(), tests.uid(5), 'image/jpeg', 10, 'ready');
select tests.act_as(5);
select lives_ok($$ select public.send_chat(tests.m(), '', tests.req(7), null, array['d0000000-0000-4000-8000-000000000001']::uuid[]) $$, 'photos are shared');

-- Pop --------------------------------------------------------------------------------------------------------------------------
reset role;
select is((select pops_at from bubble_private.merges where bubble_id = tests.m()), (tests.today() + 1 + time '12:00') at time zone 'UTC', 'it pops at noon the next day');
select is(bubble_private.pop_merges(), 0, 'not before');
update bubble_private.merges set pops_at = now() - interval '1 minute' where bubble_id = tests.m();
select is(bubble_private.pop_merges(), 1, 'then it does');
select is(bubble_private.pop_merges(), 0, 'once');
select is(tests.told(1, 'merge_popped') + tests.told(2, 'merge_popped') + tests.told(4, 'merge_popped') + tests.told(5, 'merge_popped'), 4, 'everyone in it hears');
select is(tests.told(3, 'merge_popped') + tests.told(2, 'merge_on'), 0, 'and nobody else');
select tests.act_as(2);
select throws_ok($$ select public.get_chat(tests.m()) $$, 'Bubble not found.', 'the chat is gone');
select is(jsonb_array_length(public.get_account() -> 'bubbles'), 1, 'and so is the bubble');
select throws_ok($$ select public.send_dm(tests.uid(5), 'still there?', tests.req(8)) $$, null, null, 'Bob can’t message Eve any more');
select ok(bubble_media.can_read(tests.m() || '/d0000000-0000-4000-8000-000000000001'), 'the photos are still his');
select is(public.list_merges() #>> '{popped,0,id}', tests.m()::text, 'Home shows what is left');
select is(tests.names(public.get_merge(tests.m()) -> 'people'), 'Ana Dan Eve', 'who was there');
select is(jsonb_array_length(public.get_merge(tests.m()) -> 'photos'), 1, 'and the photos');
select is((select p ->> 'connected' from jsonb_array_elements(public.get_merge(tests.m()) -> 'people') p where p ->> 'displayName' = 'Ana'), 'true', 'he already knows Ana');
select is(public.list_merges() -> 'popped', '[]'::jsonb, 'once opened, Home lets go of it');
select is(tests.told(2, 'merge_popped'), 1, 'the alert stays in the list');
select is(public.list_past_merges(tests.b(1)) #>> '{0,people}', '4', 'and it is kept in Lore');
select tests.act_as(3);
select ok(not bubble_media.can_read(tests.m() || '/d0000000-0000-4000-8000-000000000001'), 'Cara wasn’t there, so no photos');
select is(public.list_past_merges(tests.b(1)), '[]'::jsonb, 'and nothing in her Lore');

-- Who clicked
select tests.act_as(2);
select throws_ok($$ select public.pick_from_merge(tests.m(), tests.uid(3), true) $$, 'Person not found.', 'only someone who was there');
select is(public.pick_from_merge(tests.m(), tests.uid(5), true) ->> 'connected', 'false', 'Bob picks Eve');
select is(tests.told(5, 'connected'), 0, 'she isn’t told');
select tests.act_as(5);
select is((select p ->> 'picked' from jsonb_array_elements(public.get_merge(tests.m()) -> 'people') p where p ->> 'displayName' = 'Bob'), 'false', 'or shown');
select tests.act_as(2);
select lives_ok($$ select public.pick_from_merge(tests.m(), tests.uid(5), false) $$, 'he can change his mind');
select tests.act_as(5);
select is(public.pick_from_merge(tests.m(), tests.uid(2), true) ->> 'connected', 'false', 'then hers isn’t returned');
select tests.act_as(2);
select is(public.pick_from_merge(tests.m(), tests.uid(5), true) ->> 'connected', 'true', 'until it is');
select is(tests.told(5, 'connected'), 1, 'and now she hears');
select lives_ok($$ select public.send_dm(tests.uid(5), 'there you are', tests.req(9)) $$, 'they can talk');
reset role;
update bubble_private.merges set pops_at = now() - interval '8 days' where bubble_id = tests.m();
select tests.act_as(2);
select is(public.get_merge(tests.m()) ->> 'choosing', 'false', 'after a week the choosing ends');
select throws_ok($$ select public.pick_from_merge(tests.m(), tests.uid(4), true) $$, 'That merge is not available.', 'for good');
select is(jsonb_array_length(public.get_merge(tests.m()) -> 'photos'), 1, 'the photos stay');

-- Asking again is allowed once it has popped, and an ask dies with its night or its asker.
select tests.act_as(1);
select lives_ok($$ select public.ask_merge(tests.b(1), tests.uid(4), tests.today(), '', 'UTC', tests.req(10)) $$, 'they can do it again');
reset role;
update bubble_private.merge_asks set night = night - 2 where status = 'pending';
select tests.act_as(4);
select is(public.list_merges() -> 'asks', '[]'::jsonb, 'an old ask is gone');
select throws_ok($$ select public.answer_merge(tests.ask(), tests.b(2)) $$, 'That merge is no longer available.', 'and can’t be answered');

select throws_ok($$ select count(*) from bubble_private.merge_clicks $$, '42501', null, 'the tables can’t be read');
reset role;
select ok(not has_function_privilege('anon', 'public.list_merges()', 'execute') and not has_function_privilege('authenticated', 'bubble_private.pop_merges()', 'execute'), 'nothing is open to strangers');
select * from finish();
rollback;
