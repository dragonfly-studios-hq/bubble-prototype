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
create function tests.e(n int) returns uuid language sql immutable as $$ select ('e0000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.m(n int) returns uuid language sql immutable as $$ select ('a0000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.titles() returns text language sql as
  $$ select string_agg(x ->> 'title', '|') from jsonb_array_elements(public.list_albums(tests.b())) x $$;
create function tests.front(n int) returns text language sql as
  $$ select string_agg(right(x ->> 'id', 1), '') from jsonb_array_elements(public.get_album(tests.e(n)) -> 'front') x $$;
create function tests.waiting(n int) returns text language sql as
  $$ select string_agg(x ->> 'displayName', ',') from jsonb_array_elements(public.get_album(tests.e(n)) -> 'waitingFor') x $$;

-- 1 Ana and 2 Bob, who runs the bubble, 3 Cara and 4 Dan are members. 6 Fay is outside.
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'ana'), (2, 'bob'), (3, 'cara'), (4, 'dan'), (6, 'fay')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Ana'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan'), (6, 'Fay')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values (tests.b(), 'Supper', tests.uid(2));
insert into bubble_private.members (bubble_id, user_id, role)
  select tests.b(), tests.uid(n), case n when 2 then 'admin' else 'member' end from generate_series(1, 4) n;
-- Ana hosted all five: last week, long ago with photos, long ago without, next week, and one that was cancelled.
insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, place, time_zone, local_time, local_date, starts_at, status)
  select tests.e(n), tests.b(), tests.uid(1), t, 'in_person', 'Hers', 'UTC', '19:00', (now() + d)::date, now() + d, s
  from (values (1, 'Dumplings', interval '-3 days', 'confirmed'), (2, 'Beach', interval '-90 days', 'confirmed'),
    (3, 'Soup', interval '-60 days', 'confirmed'), (4, 'Karaoke', interval '6 days', 'confirmed'), (5, 'Rained off', interval '-2 days', 'cancelled')) v(n, t, d, s);
insert into bubble_private.rsvps (occurrence_id, user_id, response)
  values (tests.e(1), tests.uid(2), 'yes'), (tests.e(1), tests.uid(3), 'yes'), (tests.e(1), tests.uid(4), 'no');
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, duration_ms, state)
  select tests.m(n), tests.b(), tests.uid(o), t, 1000, case when t = 'video/mp4' then 5000 end, 'ready'
  from (values (1, 2, 'video/mp4'), (2, 2, 'image/jpeg'), (3, 3, 'image/jpeg'), (4, 1, 'image/jpeg'), (5, 3, 'image/jpeg')) v(n, o, t);
insert into bubble_private.attachments (media_id, occurrence_id, position)
  values (tests.m(1), tests.e(1), 0), (tests.m(2), tests.e(1), 1), (tests.m(3), tests.e(1), 2), (tests.m(4), tests.e(2), 0);

select tests.act_as(1);
select is(tests.titles(), 'Dumplings|Beach', 'nights with photos, and recent ones, newest first');
select is((public.list_albums(tests.b()) -> 0) - 'front' - 'at', jsonb_build_object('eventId', tests.e(1), 'bubbleId', tests.b(), 'title', 'Dumplings',
  'photos', 2, 'videos', 1, 'people', 2, 'mine', 0), 'an album says what is in it');
select is(tests.front(1), '231', 'photos lead, videos come last');
select is(public.get_album(tests.e(1)) -> 'waitingFor', '[]'::jsonb, 'everyone who came has added something, besides the person asking');
select is(jsonb_path_query_array(public.get_album(tests.e(1)), '$.files[*].canRemove'), '[true, true, true]'::jsonb, 'the host can remove anything');
select is((public.get_album(tests.e(4)) ->> 'open')::boolean, false, 'an album opens when the night starts');
select is((public.get_album(tests.e(5)) ->> 'open')::boolean, false, 'and never for one that was cancelled');

-- Photo of the night
select is(jsonb_path_query_array(public.pick_photo(tests.m(3), true), '$.files[*].picks'), '[0, 0, 1]'::jsonb, 'a pick counts');
select is(tests.front(1), '321', 'the most picked photo leads');
select is(jsonb_path_query_array(public.pick_photo(tests.m(2), true), '$.files[*].picks'), '[0, 1, 0]'::jsonb, 'choosing another moves it');
select tests.act_as(3);
select is(tests.waiting(1), 'Ana', 'the host is waited for too, and someone who said no is not');
select is(jsonb_path_query_array(public.get_album(tests.e(1)), '$.files[*].picked'), '[false, false, false]'::jsonb, 'your pick is your own');
select is(jsonb_path_query_array(public.get_album(tests.e(1)), '$.files[*].canRemove'), '[false, false, true]'::jsonb, 'anyone else can remove only theirs');
select lives_ok($$select public.pick_photo(tests.m(2), true)$$, 'two people can pick the same one');
select is(jsonb_path_query_array(public.pick_photo(tests.m(2), false), '$.files[*].picks'), '[0, 1, 0]'::jsonb, 'a pick can be taken back');
select throws_ilike($$select public.pick_photo(tests.m(5), true)$$, 'Picture not found.', 'only something in an album can be picked');

-- Removing a photo takes its picks along
select tests.act_as(2);
select lives_ok($$select public.remove_event_media(tests.m(2))$$, 'a picked photo can be removed');
select is(jsonb_path_query_array(public.get_album(tests.e(1)), '$.files[*].picks'), '[0, 0]'::jsonb, 'and its picks go with it');

-- Blocking
reset role;
insert into bubble_private.blocks (blocker_id, blocked_id) values (tests.uid(1), tests.uid(3));
select tests.act_as(1);
select is(tests.front(1), '1', 'a blocked person’s photos are hidden');
select throws_ilike($$select public.pick_photo(tests.m(3), true)$$, 'Picture not found.', 'and cannot be picked');
select tests.act_as(4);
select is(tests.front(1), '31', 'others still see them');

-- The morning after. Bob and Cara went to Ana's in New York, Dan said no, and Bob has added a photo.
reset role;
insert into bubble_private.event_occurrences (id, bubble_id, organizer_id, title, location_kind, place, link, time_zone, local_time, local_date, starts_at, duration_minutes, status)
  select tests.e(n), tests.b(), tests.uid(1), t, k, case k when 'in_person' then 'Hers' end, case k when 'online' then 'https://example.test' end, 'America/New_York', '20:00', '2027-03-05', s, 180, 'confirmed'
  from (values (6, 'Noodles', 'in_person', '2027-03-05 20:00-05'::timestamptz), (7, 'Call', 'online', '2027-03-05 20:00-05'), (8, 'Late one', 'in_person', '2027-03-06 01:00-05')) v(n, t, k, s);
insert into bubble_private.rsvps (occurrence_id, user_id, response)
  values (tests.e(6), tests.uid(2), 'yes'), (tests.e(6), tests.uid(3), 'yes'), (tests.e(6), tests.uid(4), 'no');
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state) values (tests.m(6), tests.b(), tests.uid(2), 'image/jpeg', 1000, 'ready');
insert into bubble_private.attachments (media_id, occurrence_id, position) values (tests.m(6), tests.e(6), 0);
create function tests.asked(n int) returns text language sql stable as
  $$ select string_agg(p.display_name, ',' order by p.display_name) from bubble_private.notifications x join bubble_private.profiles p on p.user_id = x.user_id where x.kind = 'album' and x.event_id = tests.e(n) $$;
select is(bubble_private.enqueue_album_nudges('2027-03-06 09:59-05'), 0, 'nobody is asked before ten');
select is(bubble_private.enqueue_album_nudges('2027-03-06 20:00-05'), 0, 'or once the next evening comes');
select is(bubble_private.enqueue_album_nudges('2027-03-06 10:00-05'), 3, 'at ten, everyone who was there and has added nothing is asked');
select is(tests.asked(6), 'Ana,Cara', 'the host and whoever came, but not someone who added a photo or said no');
select is(tests.asked(7), null, 'a call has no album to fill');
select is(tests.asked(8), 'Ana', 'a night that starts after midnight belongs to the evening before');
select bubble_private.enqueue_album_nudges('2027-03-06 11:00-05');
select is((select count(*)::int from bubble_private.notifications where kind = 'album'), 3, 'asked only once');
insert into bubble_private.media_objects (id, bubble_id, owner_id, content_type, byte_size, state) values (tests.m(7), tests.b(), tests.uid(3), 'image/jpeg', 1000, 'ready');
select is((select bubble_private.notification_visible(x) from bubble_private.notifications x where x.kind = 'album' and x.user_id = tests.uid(3)), true, 'it stays until you add something');
insert into bubble_private.attachments (media_id, occurrence_id, position) values (tests.m(7), tests.e(6), 1);
select is((select bubble_private.notification_visible(x) from bubble_private.notifications x where x.kind = 'album' and x.user_id = tests.uid(3)), false, 'and then goes away');

-- Outside
select tests.act_as(6);
select throws_ok($$select public.list_albums(tests.b())$$, null, null, 'an outsider cannot list albums');
select throws_ilike($$select public.get_album(tests.e(1))$$, 'Event not found.', 'or open one');
select throws_ilike($$select public.pick_photo(tests.m(3), true)$$, 'Event not found.', 'or pick from it');
select throws_ilike($$select count(*) from bubble_private.album_picks$$, 'permission denied%', 'or read picks directly');

select * from finish();
rollback;
