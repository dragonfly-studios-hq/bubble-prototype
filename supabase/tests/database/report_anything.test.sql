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
create function tests.x(n int) returns uuid language sql immutable as
  $$ select ('c0000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.b() returns uuid language sql immutable as $$ select 'b0000000-0000-4000-8000-000000000001'::uuid $$;
-- What an admin sees of one kind, and the report to act on.
create function tests.said(k text) returns text language sql stable as
  $$ select string_agg(r ->> 'excerpt', '|') from jsonb_array_elements(public.list_reports(tests.b())) r where r ->> 'kind' = k $$;
create function tests.r(k text) returns uuid language sql stable as
  $$ select (r ->> 'id')::uuid from jsonb_array_elements(public.list_reports(tests.b())) r where r ->> 'kind' = k limit 1 $$;
create function tests.left_of(k text) returns text language sql stable security definer as $$
  select case k when 'list' then (select count(*)::text from bubble_private.list_items) when 'question' then (select count(*)::text from bubble_private.questions)
    when 'words' then (select coalesce(words, 'none') from bubble_private.event_doors) when 'need' then (select count(*)::text from bubble_private.event_needs)
    when 'thanks' then (select string_agg('[' || note || ']', '') from bubble_private.event_thanks) when 'lore' then (select count(*)::text from bubble_private.lore)
    when 'event' then (select count(*)::text from bubble_private.event_occurrences) when 'picture' then (select count(*)::text from bubble_private.attachments)
    when 'chat' then (select count(*)::text from bubble_private.chat_messages) end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Ana runs Supper with 2 Bob, who wrote everything, and 3 Cara. 4 Dan is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(1));
insert into bubble_private.members (bubble_id, user_id, role, joined_at)
  select tests.b(), tests.uid(u), r, now() - interval '1 year' from (values (1, 'admin'), (2, 'member'), (3, 'member')) v(u, r);
insert into bubble_private.list_items (id, bubble_id, category, title, added_by) values (tests.x(1), tests.b(), 'food', 'Rude pie', tests.uid(2));
insert into bubble_private.questions (id, bubble_id, day, kind, prompt, option_a, option_b, author_id) values
  (tests.x(2), tests.b(), null, 'either', 'Rude?', 'Very', 'Extremely', tests.uid(2));
insert into bubble_private.questions (id, bubble_id, day, kind, prompt) values (tests.x(12), tests.b(), current_date, 'who', 'Who is late?');
insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, status)
  values (tests.x(3), tests.b(), tests.uid(2), 'Dinner', 'in_person', 'Bob’s', 'UTC', '12:00', current_date, now(), 'confirmed');
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, width, height, state) values (tests.x(13), tests.b(), tests.uid(2), 'image/jpeg', 10, 4, 3, 'ready');
insert into bubble_private.attachments (media_id, occurrence_id, position) values (tests.x(13), tests.x(3), 0);
insert into bubble_private.event_doors (occurrence_id, words, words_by, words_at) values (tests.x(3), 'Rude words', tests.uid(2), now());
insert into bubble_private.event_needs (id, occurrence_id, title) values (tests.x(4), tests.x(3), 'Rude ice');
insert into bubble_private.event_thanks (occurrence_id, user_id, note) values (tests.x(3), tests.uid(2), 'Rude thanks'), (tests.x(3), tests.uid(1), '');
insert into bubble_private.chat_messages (id, bubble_id, seq, sender_id, body) values (tests.x(5), tests.b(), 1, tests.uid(2), 'Rude chat');
insert into bubble_private.lore (id, bubble_id, body, said_by, context, added_by) values (tests.x(6), tests.b(), 'Rude line', tests.uid(3), 'at lunch', tests.uid(2));
insert into bubble_private.lore (id, bubble_id, chat_message_id, added_by) values (tests.x(7), tests.b(), tests.x(5), tests.uid(1));
insert into bubble_private.introductions (id, introducer_id, user_a, user_b, why) values (tests.x(8), tests.uid(2), tests.uid(3), tests.uid(4), 'Rude reason');
insert into bubble_private.merge_asks (id, from_bubble, asked_by, asked_user, night, zone, words) values
  (tests.x(9), tests.b(), tests.uid(1), tests.uid(4), current_date + 1, 'UTC', 'Rude ask'), (tests.x(10), tests.b(), tests.uid(1), tests.uid(3), current_date + 1, 'UTC', '');

-- Who can report what ---------------------------------------------------------------------------------------------------
select tests.act_as(4);
select throws_ok(format('select public.report_words(%L, %L, %L, %L)', k, tests.x(n), tests.uid(2), 'spam'), 'Content not found.', 'an outsider can’t report: ' || k)
  from (values ('list', 1), ('question', 2), ('words', 3), ('need', 4), ('thanks', 3), ('lore', 6), ('event', 3), ('picture', 13)) v(k, n);
select tests.act_as(1);
select throws_ok($$ select public.report_words('introduction', tests.x(8), null, 'spam') $$, 'Content not found.', 'an introduction is only for the people in it');
select tests.act_as(3);
select throws_ok($$ select public.report_words('merge_ask', tests.x(9), null, 'spam') $$, 'Content not found.', 'and an ask for whoever was asked');
select throws_ok($$ select public.report_words('merge_ask', tests.x(10), null, 'spam') $$, 'Content not found.', 'with nothing said there is nothing to report');
select throws_ok($$ select public.report_words('question', tests.x(12), null, 'spam') $$, 'Content not found.', 'the app’s own questions have no author');
select throws_ok($$ select public.report_words('thanks', tests.x(3), tests.uid(1), 'spam') $$, 'Content not found.', 'nor does a silent thanks');
select throws_ok($$ select public.report_words('bubble', tests.x(1), null, 'spam') $$, 'Content not found.', 'or something unknown');
select throws_ok($$ select public.report_words(null, null, null, 'spam') $$, 'Content not found.', 'or nothing');
select throws_ok($$ select public.report_words('list', tests.x(1), null, 'boring') $$, 'Choose a reason.', 'a known reason');
select throws_ok($$ select public.report_words('list', tests.x(1), null, 'spam', repeat('x', 501)) $$, 'Use up to 500 characters of detail.', 'and a short detail');
select tests.act_as(2);
select throws_ok(format('select public.report_words(%L, %L, %L, %L)', k, tests.x(n), tests.uid(2), 'spam'), 'You can’t report your own words.', 'not your own: ' || k)
  from (values ('list', 1), ('question', 2), ('words', 3), ('need', 4), ('thanks', 3), ('lore', 6), ('lore', 7), ('introduction', 8), ('event', 3), ('picture', 13)) v(k, n);

-- Reporting ----------------------------------------------------------------------------------------------------------------
select tests.act_as(3);
select is(public.report_words(k, tests.x(n), tests.uid(2), 'harassment', ' mean ') ->> 'status', 'received', 'Cara reports: ' || k || n)
  from (values ('list', 1), ('question', 2), ('words', 3), ('need', 4), ('thanks', 3), ('lore', 6), ('lore', 7), ('introduction', 8), ('event', 3), ('picture', 13)) v(k, n);
select is(public.report_words('list', tests.x(1), null, 'spam') ->> 'id', public.report_words('list', tests.x(1), null, 'other') ->> 'id', 'again changes nothing');
select throws_ok($$ select public.list_reports(tests.b()) $$, 'Only a bubble admin can see reports.', 'she can’t read them');
select tests.act_as(4);
select is(public.report_words('merge_ask', tests.x(9), null, 'spam') ->> 'status', 'received', 'Dan reports an ask');

-- What an admin sees -----------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select is(jsonb_array_length(public.list_reports(tests.b())), 9, 'everything in the bubble, once each');
select is(tests.said('list'), 'Rude pie', 'the thing on the List');
select is(tests.said('question'), 'Rude? Very / Extremely', 'the question and its choices');
select is(tests.said('words'), 'Rude words', 'the host’s words');
select is(tests.said('need'), 'Rude ice', 'what the house needs');
select is(tests.said('thanks'), 'Rude thanks', 'the thank-you');
select is(tests.said('lore'), 'Rude line (at lunch)|Rude chat', 'both kinds of Lore');
select is(tests.said('event'), E'Dinner\nBob’s', 'the get-together');
select is(tests.said('picture'), 'A photo from Dinner', 'and its picture');
select is((select count(*)::int from jsonb_array_elements(public.list_reports(tests.b())) r where r ->> 'eventId' = tests.x(3)::text), 5, 'with a way to go and look');
select ok(public.list_reports(tests.b())::text !~* 'reporter|Cara', 'and never who said so');
select is((select count(distinct r #>> '{author,displayName}') from jsonb_array_elements(public.list_reports(tests.b())) r)::int, 1, 'Bob wrote it all');
select tests.act_as(3);
select throws_ok(format('select public.resolve_report(%L, %L)', (select id from public.report_words('list', tests.x(1), null, 'spam') j, lateral (select (j ->> 'id')::uuid id) i), 'remove'),
  'Only a bubble admin can review reports.', 'a member can’t act on one');

-- Keep and remove ---------------------------------------------------------------------------------------------------------------
select tests.act_as(1);
select lives_ok($$ select public.resolve_report(tests.r('list'), 'dismiss') $$, 'keep');
select is(tests.left_of('list'), '1', 'leaves it');
select is(tests.said('list'), null, 'and closes the report');
select tests.act_as(3);
select ok(public.report_words('list', tests.x(1), null, 'spam') ? 'id', 'it can be reported again');
select tests.act_as(1);
select lives_ok(format('select public.resolve_report(tests.r(%L), %L)', k, 'remove'), 'remove: ' || k) from unnest(array['list', 'question', 'words', 'need', 'thanks', 'lore', 'lore', 'picture']) k;
select is(tests.left_of('list'), '0', 'off the List');
select is(tests.left_of('question'), '1', 'the question goes, the app’s own stays');
select is(tests.left_of('words'), 'none', 'the words go, not the get-together');
select is(tests.left_of('need'), '0', 'the need goes');
select ok(tests.left_of('thanks') !~ 'Rude' and tests.left_of('thanks') ~ '\[\]\[\]', 'a thank-you keeps its thanks and loses its words');
select is(tests.left_of('lore'), '0', 'the Lore goes');
select is(tests.left_of('chat'), '0', 'and so does the message it came from');
select is(tests.left_of('picture'), '0', 'the picture goes');
select is(tests.left_of('event'), '1', 'and none of that took the get-together');
select lives_ok($$ select public.resolve_report(tests.r('event'), 'remove') $$, 'until it is the one removed');
select is(tests.left_of('event'), '0', 'then it goes too');
select is(public.list_reports(tests.b()), '[]'::jsonb, 'nothing left to review');

-- What was sent to one person ------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.operator_reports() $$, '42501', null, 'admins can’t open the operator’s queue');
reset role;
select is((select string_agg(r ->> 'excerpt', '|' order by r ->> 'excerpt') from jsonb_array_elements(public.operator_reports()) r), 'Rude ask|Rude reason', 'which has the ask and the introduction');
select lives_ok($$ select public.close_operator_report((r ->> 'id')::uuid, 'actioned') from jsonb_array_elements(public.operator_reports()) r $$, 'closed');
select is(public.operator_reports(), '[]'::jsonb, 'and gone');
select is((select count(*)::int from bubble_private.reports where bubble_id is null and excerpt is not null), 0, 'with no copy kept');

-- Gone before anyone looked -----------------------------------------------------------------------------------------------------------
insert into bubble_private.list_items (id, bubble_id, category, title, added_by) values (tests.x(11), tests.b(), 'food', 'Brief', tests.uid(2));
select tests.act_as(3);
select ok(public.report_words('list', tests.x(11), null, 'spam') ? 'id', 'one more');
reset role;
delete from bubble_private.list_items where id = tests.x(11);
select tests.act_as(1);
select is(public.list_reports(tests.b()), '[]'::jsonb, 'something already gone needs no review');

select * from finish();
rollback;
