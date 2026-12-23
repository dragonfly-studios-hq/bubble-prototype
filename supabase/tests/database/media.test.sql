begin;
select no_plan();

create schema tests;
create table tests.kv (k text primary key, v text);
grant usage on schema tests to anon, authenticated;
grant all on tests.kv to authenticated;
create function tests.uid(n int) returns uuid language sql immutable as
  $$ select ('00000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function tests.get(key text) returns uuid language sql stable as
  $$ select v::uuid from tests.kv where k = key $$;
create function tests.act_as(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', tests.uid(n), 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function tests.req(n int) returns uuid language sql immutable as
  $$ select ('30000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
-- Stands in for the finish-upload Edge Function: marks a reserved upload ready.
create function tests.finish(media uuid, size bigint default 1000, duration int default null) returns void language plpgsql as $$
begin
  reset role;
  perform public.complete_upload(media, size, duration);
end $$;
-- A finished upload for the current user; leaves the session acting as Bob.
create function tests.ready(kind text default 'image/png') returns uuid language plpgsql as $$
declare id uuid;
begin
  id := (public.begin_upload(tests.get('bubble'), kind, 1000, case when kind = 'video/mp4' then 5000 end, null, null, gen_random_uuid()))->>'mediaId';
  perform tests.finish(id, 900, case when kind = 'video/mp4' then 5000 end);
  perform tests.act_as(2);
  return id;
end $$;
grant execute on all functions in schema tests to anon, authenticated;

-- 1 Alice (admin), 2 Bob (member), 3 Cara (outsider with her own bubble), 4 Dan (member, removed later)
insert into auth.users (id, email, email_confirmed_at)
  select tests.uid(n), name || '@example.test', now() from (values (1, 'alice'), (2, 'bob'), (3, 'cara'), (4, 'dan')) v(n, name);
insert into bubble_private.profiles (user_id, display_name)
  select tests.uid(n), name from (values (1, 'Alice'), (2, 'Bob'), (3, 'Cara'), (4, 'Dan')) v(n, name);
insert into bubble_private.bubbles (id, name, created_by) values
  ('b0000000-0000-4000-8000-000000000001', 'Brunch', tests.uid(1)),
  ('b0000000-0000-4000-8000-000000000002', 'Elsewhere', tests.uid(3));
insert into tests.kv values ('bubble', 'b0000000-0000-4000-8000-000000000001'), ('other', 'b0000000-0000-4000-8000-000000000002');
insert into bubble_private.members (bubble_id, user_id, role) values
  (tests.get('bubble'), tests.uid(1), 'admin'), (tests.get('bubble'), tests.uid(2), 'member'),
  (tests.get('bubble'), tests.uid(4), 'member'), (tests.get('other'), tests.uid(3), 'admin');

-- Reserving an upload -------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'photo', (public.begin_upload(tests.get('bubble'), 'image/jpeg', 500000, null, 800, 600, tests.req(1)))->>'mediaId';
select is(public.begin_upload(tests.get('bubble'), 'image/jpeg', 500000, null, 800, 600, tests.req(1))->>'mediaId', tests.get('photo')::text,
  'retrying a reservation returns the same one');
select is(public.begin_upload(tests.get('bubble'), 'image/jpeg', 500000, null, 800, 600, tests.req(1))->>'path',
  tests.get('bubble')::text || '/' || tests.get('photo')::text, 'the path is the bubble id then the media id');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/jpeg', 1, null, null, null, tests.req(1))$$,
  '%different input%', 'reusing a request id with another file is rejected');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/svg+xml', 100, null, null, null, tests.req(2))$$,
  'Choose a JPEG%', 'unsupported types are rejected');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'video/quicktime', 100, 1000, null, null, tests.req(2))$$,
  'Choose a JPEG%', 'QuickTime is not accepted');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/png', 20971521, null, null, null, tests.req(3))$$,
  'Choose a file up to 20 MB.', 'files over 20 MB are rejected');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/png', 0, null, null, null, tests.req(3))$$,
  'Choose a file up to 20 MB.', 'empty files are rejected');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'video/mp4', 1000, null, null, null, tests.req(4))$$,
  'Choose a video up to 30 seconds.', 'a video needs a duration');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'video/mp4', 1000, 30001, null, null, tests.req(4))$$,
  'Choose a video up to 30 seconds.', 'videos over 30 seconds are rejected');
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/png', 1000, 5000, null, null, tests.req(4))$$,
  'Choose a JPEG%', 'a photo cannot have a duration');
select lives_ok($$select public.begin_upload(tests.get('bubble'), 'video/mp4', 1000, 30000, 320, 240, tests.req(5))$$, 'a 30 second video is accepted');
select tests.act_as(3);
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/jpeg', 100, null, null, null, tests.req(1))$$,
  '%', 'an outsider cannot reserve an upload');
select tests.act_as(2);

-- Pending files cannot be posted or read ------------------------------------------------------------
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'hi', tests.req(10), null, null, null, array[tests.get('photo')])$$,
  'Choose files that finished uploading.', 'an unfinished upload cannot be attached');
select is(bubble_media.can_upload(tests.get('bubble')::text || '/' || tests.get('photo')::text), true, 'the owner may upload into a pending slot');
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('photo')::text), false, 'pending files are not readable');
select tests.act_as(1);
select is(bubble_media.can_upload(tests.get('bubble')::text || '/' || tests.get('photo')::text), false, 'another member cannot upload into your slot');
select tests.act_as(2);

-- Posting with media --------------------------------------------------------------------------------
select tests.finish(tests.get('photo'), 480000);
select tests.act_as(2);
select is(bubble_media.can_upload(tests.get('bubble')::text || '/' || tests.get('photo')::text), false, 'a finished file cannot be overwritten');
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('photo')::text), false, 'a finished but unattached file is still not readable');
insert into tests.kv select 'p1', (public.create_post(tests.get('bubble'), 'update', '', tests.req(11), null, null, null, array[tests.get('photo')]))->>'id';
select is(jsonb_array_length(public.get_post(tests.get('p1'))->'post'->'attachments'), 1, 'a post can be only a photo');
select is(public.get_post(tests.get('p1'))->'post'->'attachments'->0->>'contentType', 'image/jpeg', 'attachments describe the file');
select is((public.get_post(tests.get('p1'))->'post'->'attachments'->0->>'byteSize')::int, 480000, 'the stored size is the verified one');
select is(public.get_post(tests.get('p1'))->'post'->'attachments'->0->>'path',
  tests.get('bubble')::text || '/' || tests.get('photo')::text, 'attachments carry the storage path');
select is(public.create_post(tests.get('bubble'), 'update', '', tests.req(11), null, null, null, array[tests.get('photo')])->>'id', tests.get('p1')::text,
  'retrying the post does not duplicate it');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'again', tests.req(12), null, null, null, array[tests.get('photo')])$$,
  'Choose files that finished uploading.', 'a file belongs to one post');
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('photo')::text), true, 'a member can read attached files');
select tests.act_as(3);
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('photo')::text), false, 'an outsider cannot read them');
select tests.act_as(2);

-- Selection rules -----------------------------------------------------------------------------------
insert into tests.kv select 'm' || n, tests.ready() from generate_series(1, 5) n;
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'five', tests.req(20), null, null, null,
  array[tests.get('m1'), tests.get('m2'), tests.get('m3'), tests.get('m4'), tests.get('m5')])$$,
  'Use up to 4 files%', 'a post holds at most 4 files');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'dup', tests.req(21), null, null, null,
  array[tests.get('m1'), tests.get('m1')])$$, 'Choose each file once.', 'a file cannot be attached twice to one post');
insert into tests.kv select 'p4', (public.create_post(tests.get('bubble'), 'update', 'four', tests.req(22), null, null, null,
  array[tests.get('m4'), tests.get('m3'), tests.get('m2'), tests.get('m1')]))->>'id';
select is((select jsonb_agg(a->>'id') from jsonb_array_elements(public.get_post(tests.get('p4'))->'post'->'attachments') a),
  jsonb_build_array(tests.get('m4')::text, tests.get('m3')::text, tests.get('m2')::text, tests.get('m1')::text), 'attachments keep the chosen order');
select tests.act_as(4);
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'steal', tests.req(23), null, null, null, array[tests.get('m5')])$$,
  'Choose files that finished uploading.', 'you cannot attach someone else’s upload');
select tests.act_as(2);
select tests.act_as(3);
select throws_ilike($$select public.create_post(tests.get('other'), 'update', 'wrong bubble', tests.req(24), null, null, null, array[tests.get('m5')])$$,
  'Choose files that finished uploading.', 'media from another bubble cannot be attached');
select tests.act_as(2);
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', '', tests.req(25))$$,
  'Use 1–2000 characters%', 'a post with no text and no files is still rejected');
select throws_ilike($$select public.create_post(tests.get('bubble'), 'update', 'hi', tests.req(26), null, null, null, array[tests.uid(9)])$$,
  'Choose files that finished uploading.', 'unknown files are rejected');

-- Videos and activities -----------------------------------------------------------------------------
insert into tests.kv select 'clip', tests.ready('video/mp4');
insert into tests.kv select 'pv', (public.create_post(tests.get('bubble'), 'activity', '', tests.req(30), 'watched', 'A film', null, array[tests.get('clip')]))->>'id';
select is((public.get_post(tests.get('pv'))->'post'->'attachments'->0->>'durationMs')::int, 5000, 'a video keeps its verified duration');
select is(public.get_post(tests.get('pv'))->'post'->'activity'->>'title', 'A film', 'media works on activity posts too');

-- Editing -------------------------------------------------------------------------------------------
select lives_ok($$select public.edit_post(tests.get('p1'), '', 1)$$, 'a post with a photo may be edited to no text');
insert into tests.kv select 'plain', (public.create_post(tests.get('bubble'), 'update', 'text only', tests.req(31)))->>'id';
select throws_ilike($$select public.edit_post(tests.get('plain'), '', 1)$$, 'Use 1–2000 characters%', 'a post without files still needs text');

-- Removing members and deleting posts ---------------------------------------------------------------
reset role;
update bubble_private.members set status = 'removed' where bubble_id = tests.get('bubble') and user_id = tests.uid(4);
select tests.act_as(4);
select is(bubble_media.can_read(tests.get('bubble')::text || '/' || tests.get('photo')::text), false, 'a removed member can no longer read files');
select tests.act_as(2);
select public.delete_post(tests.get('p1'));
reset role;
select isnt((select released_at from bubble_private.media_objects where id = tests.get('photo')), null, 'deleting a post marks its files released');
select is((select count(*)::int from bubble_private.attachments where post_id = tests.get('p1')), 0, 'deleting a post removes its attachments');
select is((public.stale_media(500)) @> jsonb_build_array(jsonb_build_object('id', tests.get('photo'),
  'path', tests.get('bubble')::text || '/' || tests.get('photo')::text)), true, 'released files are listed for cleanup');
select is((public.stale_media(500)) @> jsonb_build_array(jsonb_build_object('id', tests.get('m1'),
  'path', tests.get('bubble')::text || '/' || tests.get('m1')::text)), false, 'files on live posts are not listed');

-- Abandoned uploads ---------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'abandoned', (public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, tests.req(50)))->>'mediaId';
reset role;
select is((public.stale_media(500)) @> jsonb_build_array(jsonb_build_object('id', tests.get('abandoned'))), false, 'a fresh pending upload is kept');
update bubble_private.media_objects set created_at = clock_timestamp() - interval '25 hours' where id = tests.get('abandoned');
select is(exists (select from jsonb_array_elements(public.stale_media(500)) s where s->>'id' = tests.get('abandoned')::text), true,
  'an upload never attached within 24 hours is listed');
select public.forget_media(array[tests.get('abandoned'), tests.get('m1')]);
select is((select count(*)::int from bubble_private.media_objects where id = tests.get('abandoned')), 0, 'forgetting removes the record');
select is((select count(*)::int from bubble_private.media_objects where id = tests.get('m1')), 1, 'forgetting never removes a file on a live post');

-- Rejected uploads ----------------------------------------------------------------------------------
select tests.act_as(2);
insert into tests.kv select 'bad', (public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, tests.req(51)))->>'mediaId';
reset role;
select public.reject_upload(tests.get('bad'));
select is((select count(*)::int from bubble_private.media_objects where id = tests.get('bad')), 0, 'a rejected upload leaves no record');
select throws_ilike($$select public.upload_info(tests.get('bad'), tests.uid(2))$$, 'Upload not found.', 'rejected uploads cannot be finished');
select throws_ilike($$select public.upload_info(tests.get('m5'), tests.uid(3))$$, 'Upload not found.', 'only the owner may finish an upload');

-- Limits and access ---------------------------------------------------------------------------------
select tests.act_as(2);
select lives_ok(format($$select public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, %L)$$, tests.req(60 + n)), 'reserving under the cap works')
  from generate_series(1, 19) n;
select throws_ilike($$select public.begin_upload(tests.get('bubble'), 'image/png', 1000, null, null, null, tests.req(90))$$,
  'Too many pending uploads%', 'no more than 20 uploads may be pending');
select throws_ilike($$select public.complete_upload(tests.get('m5'), 1, null)$$, '%permission denied%', 'clients cannot mark uploads ready');
select throws_ilike($$select public.stale_media()$$, '%permission denied%', 'clients cannot list stale files');
select throws_ilike($$select * from bubble_private.media_objects$$, '%permission denied%', 'clients cannot read media records directly');

select * from finish();
rollback;
