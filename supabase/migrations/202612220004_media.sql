begin;

-- Photos, GIFs and short videos on posts. Files live in a private Storage bucket; this migration owns who may
-- write and read them. A file starts as a pending media object, is uploaded directly by the client, then the
-- finish-upload Edge Function checks the real bytes and marks it ready. Only ready, attached media is readable,
-- and only by current members. Abandoned and orphaned files are listed by stale_media for cleanup-media.
--
-- Limits (design): 4 files per post, 20 MB per file, 30 seconds per video (500 ms of container rounding).

-- A post may now be text-less when it has attachments; the functions below enforce the rule.
alter table bubble_private.posts drop constraint posts_body_check;
alter table bubble_private.posts add constraint posts_body_check check (length(btrim(body)) <= 2000);

create table bubble_private.media_objects (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  owner_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4')),
  byte_size bigint not null check (byte_size between 1 and 20971520),
  duration_ms integer check (duration_ms between 1 and 30500),
  width integer check (width between 1 and 20000),
  height integer check (height between 1 and 20000),
  state text not null default 'pending' check (state in ('pending', 'ready')),
  object_key text generated always as (bubble_id::text || '/' || id::text) stored,
  created_at timestamptz not null default clock_timestamp(),
  -- Set when the post carrying this file is deleted, so cleanup does not wait for the 24 hour grace period.
  released_at timestamptz,
  check ((content_type = 'video/mp4') = (duration_ms is not null)),
  unique (object_key)
);
create index on bubble_private.media_objects (owner_id, state);

-- Each attachment has exactly one parent. Posts are the only parent so far; direct messages and events add
-- their own parent column and a num_nonnulls check when they arrive.
create table bubble_private.attachments (
  media_id uuid primary key references bubble_private.media_objects on delete cascade,
  post_id uuid not null references bubble_private.posts on delete cascade,
  position smallint not null check (position between 0 and 3),
  unique (post_id, position)
);

alter table bubble_private.media_objects enable row level security;
alter table bubble_private.attachments enable row level security;
revoke all on bubble_private.media_objects, bubble_private.attachments from public, anon, authenticated;

create function bubble_private.release_media() returns trigger
language plpgsql set search_path = '' as $$
begin
  update bubble_private.media_objects set released_at = clock_timestamp() where id = old.media_id;
  return old;
end $$;
create trigger attachments_release after delete on bubble_private.attachments
  for each row execute function bubble_private.release_media();

-- Storage policies ---------------------------------------------------------------------------------------
-- Storage evaluates these as the signed-in user, who has no access to bubble_private, so the checks live in
-- security definer functions in their own schema.
create schema bubble_media;
grant usage on schema bubble_media to authenticated;

-- Upload only into the pending slot reserved for you, while you are still a member of an active bubble.
create function bubble_media.can_upload(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.owner_id = auth.uid() and m.state = 'pending' and b.status = 'active'
      and bubble_private.is_active_member(m.bubble_id, auth.uid()));
$$;

-- Read only verified files attached to a post, and only as a current member of that active bubble.
create function bubble_media.can_read(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m
    join bubble_private.attachments a on a.media_id = m.id
    join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.state = 'ready' and b.status = 'active'
      and bubble_private.is_active_member(m.bubble_id, auth.uid()));
$$;
revoke all on all functions in schema bubble_media from public, anon;
grant execute on all functions in schema bubble_media to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('bubble-media', 'bubble-media', false, 20971520,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "members read attached media" on storage.objects for select to authenticated
  using (bucket_id = 'bubble-media' and bubble_media.can_read(name));
create policy "owners upload reserved media" on storage.objects for insert to authenticated
  with check (bucket_id = 'bubble-media' and bubble_media.can_upload(name));

-- Client RPCs ---------------------------------------------------------------------------------------------

-- Reserves a pending upload. Retrying with the same request id returns the same reservation.
create function public.begin_upload(p_bubble uuid, p_content_type text, p_byte_size bigint, p_duration_ms integer,
  p_width integer, p_height integer, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; media record; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_content_type is null or p_content_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4') then
    raise exception 'Choose a JPEG, PNG, WebP or GIF photo, or an MP4 video.'; end if;
  if p_byte_size is null or p_byte_size not between 1 and 20971520 then raise exception 'Choose a file up to 20 MB.'; end if;
  if p_content_type = 'video/mp4' then
    if p_duration_ms is null or p_duration_ms not between 1 and 30000 then raise exception 'Choose a video up to 30 seconds.'; end if;
  elsif p_duration_ms is not null then
    raise exception 'Choose a JPEG, PNG, WebP or GIF photo, or an MP4 video.';
  end if;
  if p_width is not null and p_width not between 1 and 20000 or p_height is not null and p_height not between 1 and 20000 then
    raise exception 'Choose a photo or video with valid dimensions.'; end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('begin_upload', p_request,
    jsonb_build_object('bubble', p_bubble, 'type', p_content_type, 'size', p_byte_size, 'duration', p_duration_ms,
      'width', p_width, 'height', p_height));
  if claim.replay then return claim.stored; end if;
  if (select count(*) from bubble_private.media_objects m where m.owner_id = auth.uid() and m.state = 'pending') >= 20 then
    raise exception 'Too many pending uploads. Finish or remove some, then try again.'; end if;
  insert into bubble_private.media_objects (bubble_id, owner_id, content_type, byte_size, duration_ms, width, height)
    values (p_bubble, auth.uid(), p_content_type, p_byte_size, p_duration_ms, p_width, p_height) returning * into media;
  output := jsonb_build_object('mediaId', media.id, 'path', media.object_key);
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'begin_upload' and request_id = p_request;
  return output;
end $$;

-- Service-only functions for the Edge Functions. The Edge Function authenticates the caller, then passes the
-- user id; a client could never call these to skip the byte checks.
create function public.upload_info(p_media uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare media record;
begin
  select * into media from bubble_private.media_objects where id = p_media and owner_id = p_user;
  if not found then raise exception 'Upload not found.'; end if;
  return jsonb_build_object('state', media.state, 'path', media.object_key, 'contentType', media.content_type,
    'byteSize', media.byte_size, 'durationMs', media.duration_ms);
end $$;

create function public.complete_upload(p_media uuid, p_byte_size bigint, p_duration_ms integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update bubble_private.media_objects set state = 'ready', byte_size = p_byte_size, duration_ms = p_duration_ms
    where id = p_media and state = 'pending';
  if not found then raise exception 'Upload not found.'; end if;
end $$;

create function public.reject_upload(p_media uuid) returns void
language sql security definer set search_path = '' as $$
  delete from bubble_private.media_objects where id = p_media and state = 'pending';
$$;

-- Files nobody can reach any more: a post was deleted, or the upload never became part of a post within a day.
create function public.stale_media(p_limit integer default 100) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'path', t.object_key)), '[]'::jsonb)
  from (select m.id, m.object_key from bubble_private.media_objects m
    where not exists (select from bubble_private.attachments a where a.media_id = m.id)
      and (m.released_at is not null or m.created_at < clock_timestamp() - interval '24 hours')
    order by m.created_at limit least(greatest(p_limit, 1), 500)) t;
$$;

create function public.forget_media(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from bubble_private.media_objects m where m.id = any(p_ids)
    and not exists (select from bubble_private.attachments a where a.media_id = m.id);
$$;

-- Posts with attachments -----------------------------------------------------------------------------------

create or replace function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer),
    'activity', case when a.post_id is not null then
      jsonb_build_object('type', a.activity_type, 'title', a.title, 'verdict', rc.verdict) end,
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'path', m.object_key,
        'contentType', m.content_type, 'byteSize', m.byte_size, 'durationMs', m.duration_ms,
        'width', m.width, 'height', m.height) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
      where t.post_id = p.id), '[]'::jsonb))
  from bubble_private.posts p
  join bubble_private.profiles pr on pr.user_id = p.author_id
  left join bubble_private.activities a on a.post_id = p.id
  left join bubble_private.recommendations rc on rc.post_id = p.id
  where p.id = p_post;
$$;

-- p_media lists ready uploads in display order. A post needs text or at least one file; an activity needs neither.
drop function public.create_post(uuid, text, text, uuid, text, text, text);
create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid,
  p_activity_type text default null, p_title text default null, p_verdict text default null,
  p_media uuid[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; pid uuid; output jsonb; new_body text := btrim(coalesce(p_body, '')); new_title text := btrim(coalesce(p_title, ''));
  media uuid[] := coalesce(p_media, '{}'); media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_kind not in ('update', 'major_update', 'activity') then raise exception 'Choose a post type.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files in a post.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  if p_kind = 'activity' then
    if p_activity_type is null or p_activity_type not in (
      'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music') then
      raise exception 'Choose an activity.'; end if;
    if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for what you did.'; end if;
    if length(new_body) > 2000 then raise exception 'Use up to 2000 characters for a comment.'; end if;
    if p_verdict is not null and p_verdict not in ('highly_recommend', 'mixed', 'would_skip') then
      raise exception 'Choose a verdict.'; end if;
  else
    if p_activity_type is not null or p_title is not null or p_verdict is not null then
      raise exception 'Choose a post type.'; end if;
    if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
      raise exception 'Use 1–2000 characters for a post.'; end if;
  end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', new_body,
      'type', p_activity_type, 'title', nullif(new_title, ''), 'verdict', p_verdict, 'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;
  -- The files must be this member's ready uploads for this bubble; attachments' primary key stops two posts
  -- (even concurrent ones) from claiming the same upload.
  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = auth.uid() and m.bubble_id = p_bubble and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body)
    values (p_bubble, auth.uid(), p_kind, new_body) returning id into pid;
  insert into bubble_private.attachments (media_id, post_id, position)
    select t.id, pid, (t.n - 1)::smallint from unnest(media) with ordinality as t(id, n);
  if p_kind = 'activity' then
    insert into bubble_private.activities (post_id, activity_type, title) values (pid, p_activity_type, new_title);
    if p_verdict is not null then
      insert into bubble_private.recommendations (post_id, verdict) values (pid, p_verdict);
    end if;
  end if;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

-- Text may be emptied when the post has an activity or attachments to stand on.
create or replace function public.edit_post(p_post uuid, p_body text, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare post record; new_body text := btrim(coalesce(p_body, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  select * into post from bubble_private.posts where id = p_post for update;
  if post.kind = 'activity' then
    if length(new_body) > 2000 then raise exception 'Use up to 2000 characters for a comment.'; end if;
  elsif length(new_body) > 2000 or (length(new_body) = 0 and not exists (
      select from bubble_private.attachments a where a.post_id = p_post)) then
    raise exception 'Use 1–2000 characters for a post.';
  end if;
  if post.author_id <> auth.uid() then raise exception 'Only the author can edit a post.'; end if;
  if post.version <> p_version then raise exception 'This post was changed by someone else. Reload and try again.'; end if;
  update bubble_private.posts set body = new_body, version = version + 1, edited_at = now() where id = p_post;
  return bubble_private.post_json(p_post, auth.uid());
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.begin_upload(uuid, text, bigint, integer, integer, integer, uuid),
  public.create_post(uuid, text, text, uuid, text, text, text, uuid[]), public.edit_post(uuid, text, integer),
  public.upload_info(uuid, uuid), public.complete_upload(uuid, bigint, integer), public.reject_upload(uuid),
  public.stale_media(integer), public.forget_media(uuid[])
  from public, anon, authenticated;
grant execute on function
  public.begin_upload(uuid, text, bigint, integer, integer, integer, uuid),
  public.create_post(uuid, text, text, uuid, text, text, text, uuid[]), public.edit_post(uuid, text, integer)
  to authenticated;
grant execute on function
  public.upload_info(uuid, uuid), public.complete_upload(uuid, bigint, integer), public.reject_upload(uuid),
  public.stale_media(integer), public.forget_media(uuid[])
  to service_role;
commit;
