begin;

-- Direct messages. One thread per pair of people, however many bubbles they share. Sending needs a shared active
-- bubble and no block in either direction; reading needs only being in the thread, so history stays readable after
-- the last shared bubble is gone. A bubble admin has no access to a thread. Files travel with the message and are
-- readable only by the two participants. Realtime refreshes arrive in a later step, so clients fetch on open.

-- Threads store the pair in a fixed order (user_a < user_b), so there is exactly one row per pair.
create table bubble_private.dm_threads (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references bubble_private.profiles(user_id) on delete cascade,
  user_b uuid not null references bubble_private.profiles(user_id) on delete cascade,
  last_seq bigint not null default 0,
  last_message_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (user_a < user_b),
  unique (user_a, user_b)
);
create index on bubble_private.dm_threads (user_a, last_message_at desc, id desc) where last_seq > 0;
create index on bubble_private.dm_threads (user_b, last_message_at desc, id desc) where last_seq > 0;

-- seq counts messages in a thread from 1 and is assigned while the thread row is locked, so it never has gaps
-- or duplicates and a read cursor can be a single number.
create table bubble_private.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references bubble_private.dm_threads on delete cascade,
  seq bigint not null check (seq >= 1),
  sender_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  body text not null default '' check (length(btrim(body)) <= 2000),
  -- A private reply points at the post or reply it answers. Deleting the original keeps the message and the
  -- kind, so readers see "Original unavailable" instead of the source disappearing silently.
  source_kind text check (source_kind in ('post', 'reply')),
  source_post_id uuid references bubble_private.posts on delete set null,
  source_reply_id uuid references bubble_private.replies on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (thread_id, seq),
  check (source_kind is not null or (source_post_id is null and source_reply_id is null)),
  check (source_kind is distinct from 'post' or source_reply_id is null),
  check (source_kind is distinct from 'reply' or source_post_id is null)
);

-- One read cursor per participant and thread; it only ever moves forward.
create table bubble_private.dm_read_state (
  thread_id uuid not null references bubble_private.dm_threads on delete cascade,
  user_id uuid not null references bubble_private.profiles on delete cascade,
  read_seq bigint not null default 0 check (read_seq >= 0),
  primary key (thread_id, user_id)
);

create table bubble_private.blocks (
  blocker_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  blocked_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index on bubble_private.blocks (blocked_id);

alter table bubble_private.dm_threads enable row level security;
alter table bubble_private.messages enable row level security;
alter table bubble_private.dm_read_state enable row level security;
alter table bubble_private.blocks enable row level security;
revoke all on bubble_private.dm_threads, bubble_private.messages, bubble_private.dm_read_state, bubble_private.blocks
  from public, anon, authenticated;

-- Files on messages: a third attachment parent. A message's files belong to no bubble, so the media object's
-- bubble becomes optional and its storage key falls back to a "direct" folder.
alter table bubble_private.media_objects alter column bubble_id drop not null;
alter table bubble_private.media_objects drop column object_key;
alter table bubble_private.media_objects add column object_key text
  generated always as (coalesce(bubble_id::text, 'direct') || '/' || id::text) stored;
alter table bubble_private.media_objects add constraint media_objects_object_key_key unique (object_key);

alter table bubble_private.attachments add column message_id uuid references bubble_private.messages on delete cascade;
alter table bubble_private.attachments drop constraint attachments_one_parent;
alter table bubble_private.attachments add constraint attachments_one_parent
  check (num_nonnulls(post_id, occurrence_id, message_id) = 1);
alter table bubble_private.attachments add constraint attachments_message_position_key unique (message_id, position);

-- Helpers (not exposed) ---------------------------------------------------------------------------

create function bubble_private.share_bubble(p_a uuid, p_b uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.members x
    join bubble_private.members y on y.bubble_id = x.bubble_id and y.user_id = p_b and y.status = 'active'
    join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
    where x.user_id = p_a and x.status = 'active');
$$;

create function bubble_private.is_blocked(p_a uuid, p_b uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a));
$$;

create function bubble_private.can_message(p_from uuid, p_to uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_from <> p_to and bubble_private.share_bubble(p_from, p_to) and not bubble_private.is_blocked(p_from, p_to);
$$;

-- One message for blocked and no-longer-shared, so a block never tells the other person it was them.
create function bubble_private.require_can_message(p_other uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_other is null or p_other = auth.uid() then raise exception 'Choose someone else to message.'; end if;
  if not bubble_private.can_message(auth.uid(), p_other) then raise exception 'You can''t send messages to this person.'; end if;
end $$;

-- The thread for a pair, or null when they have never exchanged a message.
create function bubble_private.dm_thread_between(p_a uuid, p_b uuid) returns uuid
language sql stable set search_path = '' as $$
  select id from bubble_private.dm_threads where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b);
$$;

-- The viewer's side of a conversation: who it is with, unread count and whether they may send right now.
create function bubble_private.dm_thread_json(p_thread uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id,
    'other', jsonb_build_object('userId', o.user_id, 'displayName', o.display_name),
    'lastSeq', t.last_seq, 'readSeq', coalesce(rs.read_seq, 0), 'unread', t.last_seq - coalesce(rs.read_seq, 0),
    'lastMessageAt', t.last_message_at,
    'canSend', bubble_private.can_message(p_viewer, o.user_id),
    'blockedByMe', exists (select from bubble_private.blocks b where b.blocker_id = p_viewer and b.blocked_id = o.user_id),
    'lastMessage', (select jsonb_build_object('senderId', m.sender_id, 'body', left(m.body, 200),
        'attachmentCount', (select count(*)::integer from bubble_private.attachments a where a.message_id = m.id),
        'createdAt', m.created_at)
      from bubble_private.messages m where m.thread_id = t.id and m.seq = t.last_seq))
  from bubble_private.dm_threads t
  join bubble_private.profiles o on o.user_id = case when t.user_a = p_viewer then t.user_b else t.user_a end
  left join bubble_private.dm_read_state rs on rs.thread_id = t.id and rs.user_id = p_viewer
  where t.id = p_thread and p_viewer in (t.user_a, t.user_b);
$$;

-- What a private reply was about, resolved now under the viewer's current access.
create function bubble_private.message_source(p_message bubble_private.messages, p_viewer uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare rep bubble_private.replies; post bubble_private.posts; shown text;
begin
  if p_message.source_kind is null then return null; end if;
  if p_message.source_kind = 'reply' then
    select * into rep from bubble_private.replies where id = p_message.source_reply_id;
    select * into post from bubble_private.posts where id = rep.post_id;
  else
    select * into post from bubble_private.posts where id = p_message.source_post_id;
  end if;
  if post.id is null or not exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.bubble_id = post.bubble_id and m.user_id = p_viewer and m.status = 'active' and b.status = 'active') then
    return jsonb_build_object('kind', p_message.source_kind, 'available', false);
  end if;
  shown := case when p_message.source_kind = 'reply' then rep.body else coalesce(nullif(btrim(post.body), ''),
    (select a.title from bubble_private.activities a where a.post_id = post.id), '') end;
  return jsonb_build_object('kind', p_message.source_kind, 'available', true, 'postId', post.id, 'replyId', rep.id,
    'bubbleId', post.bubble_id, 'bubbleName', (select b.name from bubble_private.bubbles b where b.id = post.bubble_id),
    'authorName', (select p.display_name from bubble_private.profiles p
      where p.user_id = case when p_message.source_kind = 'reply' then rep.author_id else post.author_id end),
    'excerpt', left(shown, 140));
end $$;

create function bubble_private.message_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'threadId', m.thread_id, 'seq', m.seq, 'senderId', m.sender_id,
    'senderName', pr.display_name, 'body', m.body, 'createdAt', m.created_at,
    'source', bubble_private.message_source(m, p_viewer),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', md.id, 'path', md.object_key,
        'contentType', md.content_type, 'byteSize', md.byte_size, 'durationMs', md.duration_ms,
        'width', md.width, 'height', md.height) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects md on md.id = t.media_id
      where t.message_id = m.id), '[]'::jsonb))
  from bubble_private.messages m join bubble_private.profiles pr on pr.user_id = m.sender_id
  where m.id = p_message;
$$;

create function bubble_private.unread_total(p_viewer uuid) returns integer
language sql stable set search_path = '' as $$
  select coalesce(sum(t.last_seq - coalesce(rs.read_seq, 0)), 0)::integer
  from bubble_private.dm_threads t
  left join bubble_private.dm_read_state rs on rs.thread_id = t.id and rs.user_id = p_viewer
  where t.last_seq > 0 and p_viewer in (t.user_a, t.user_b);
$$;

-- Shared by both upload reservations: the same type, size, duration and dimension rules for every file.
create function bubble_private.check_upload(p_content_type text, p_byte_size bigint, p_duration_ms integer,
  p_width integer, p_height integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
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
end $$;

-- Storage rules ------------------------------------------------------------------------------------

-- Bubble files still need current membership. A message file needs nothing more here: the reservation already
-- checked that the owner could message the recipient, and the file stays invisible until it is sent.
create or replace function bubble_media.can_upload(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m left join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.owner_id = auth.uid() and m.state = 'pending'
      and (m.bubble_id is null or (b.status = 'active' and bubble_private.is_active_member(m.bubble_id, auth.uid()))));
$$;

-- Bubble files are read by current members; message files only by the two people in the thread, for as long as
-- the history is retained.
create or replace function bubble_media.can_read(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m
    join bubble_private.attachments a on a.media_id = m.id
    left join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.state = 'ready' and (
      (m.bubble_id is not null and b.status = 'active' and bubble_private.is_active_member(m.bubble_id, auth.uid()))
      or (a.message_id is not null and exists (select from bubble_private.messages x
          join bubble_private.dm_threads t on t.id = x.thread_id
          where x.id = a.message_id and auth.uid() in (t.user_a, t.user_b)))));
$$;

-- Client RPCs ---------------------------------------------------------------------------------------------

create or replace function public.begin_upload(p_bubble uuid, p_content_type text, p_byte_size bigint, p_duration_ms integer,
  p_width integer, p_height integer, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; media record; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.check_upload(p_content_type, p_byte_size, p_duration_ms, p_width, p_height);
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

-- Reserves a slot for a file in a message to p_recipient. Same flow as begin_upload; the recipient is only used
-- to check that sending is allowed now.
create function public.begin_dm_upload(p_recipient uuid, p_content_type text, p_byte_size bigint, p_duration_ms integer,
  p_width integer, p_height integer, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; media record; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.check_upload(p_content_type, p_byte_size, p_duration_ms, p_width, p_height);
  perform bubble_private.require_can_message(p_recipient);
  select * into claim from bubble_private.claim_request('begin_dm_upload', p_request,
    jsonb_build_object('recipient', p_recipient, 'type', p_content_type, 'size', p_byte_size, 'duration', p_duration_ms,
      'width', p_width, 'height', p_height));
  if claim.replay then return claim.stored; end if;
  if (select count(*) from bubble_private.media_objects m where m.owner_id = auth.uid() and m.state = 'pending') >= 20 then
    raise exception 'Too many pending uploads. Finish or remove some, then try again.'; end if;
  insert into bubble_private.media_objects (bubble_id, owner_id, content_type, byte_size, duration_ms, width, height)
    values (null, auth.uid(), p_content_type, p_byte_size, p_duration_ms, p_width, p_height) returning * into media;
  output := jsonb_build_object('mediaId', media.id, 'path', media.object_key);
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'begin_dm_upload' and request_id = p_request;
  return output;
end $$;

-- Sends one message and returns { thread, message }. A retry with the same request id returns the original.
-- A private reply names the post or reply (not both); its author must be the recipient and both people must
-- be able to open it now. p_media lists ready message uploads (see begin_dm_upload) in display order.
create function public.send_dm(p_recipient uuid, p_body text, p_request uuid, p_source_post uuid default null,
  p_source_reply uuid default null, p_media uuid[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; output jsonb; thread record; msg bubble_private.messages; new_body text := btrim(coalesce(p_body, ''));
  media uuid[] := coalesce(p_media, '{}'); media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
  uid uuid := auth.uid(); source_post uuid; source_author uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
    raise exception 'Use 1–2000 characters for a message.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files in a message.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  if p_source_post is not null and p_source_reply is not null then raise exception 'Choose one post or reply to answer.'; end if;
  perform bubble_private.require_can_message(p_recipient);
  select * into claim from bubble_private.claim_request('send_dm', p_request,
    jsonb_build_object('recipient', p_recipient, 'body', new_body, 'post', p_source_post, 'reply', p_source_reply,
      'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;

  if p_source_post is not null or p_source_reply is not null then
    if p_source_reply is not null then
      select r.post_id, r.author_id into source_post, source_author from bubble_private.replies r where r.id = p_source_reply;
    else
      select p.id, p.author_id into source_post, source_author from bubble_private.posts p where p.id = p_source_post;
    end if;
    if source_post is null or not exists (select from bubble_private.posts p
        where p.id = source_post and bubble_private.is_active_member(p.bubble_id, uid)
          and bubble_private.is_active_member(p.bubble_id, p_recipient)
          and (select b.status from bubble_private.bubbles b where b.id = p.bubble_id) = 'active')
      then raise exception 'Post not found.'; end if;
    if source_author <> p_recipient then raise exception 'Choose a post or reply written by this person.'; end if;
  end if;

  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = uid and m.bubble_id is null and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;

  insert into bubble_private.dm_threads (user_a, user_b) values (least(uid, p_recipient), greatest(uid, p_recipient))
    on conflict do nothing;
  select * into thread from bubble_private.dm_threads
    where user_a = least(uid, p_recipient) and user_b = greatest(uid, p_recipient) for update;
  insert into bubble_private.messages (thread_id, seq, sender_id, body, source_kind, source_post_id, source_reply_id)
    values (thread.id, thread.last_seq + 1, uid, new_body,
      case when p_source_reply is not null then 'reply' when p_source_post is not null then 'post' end,
      p_source_post, p_source_reply) returning * into msg;
  insert into bubble_private.attachments (media_id, message_id, position)
    select t.id, msg.id, (t.n - 1)::smallint from unnest(media) with ordinality as t(id, n);
  update bubble_private.dm_threads set last_seq = msg.seq, last_message_at = msg.created_at where id = thread.id;
  -- Your own message is read by you.
  insert into bubble_private.dm_read_state (thread_id, user_id, read_seq) values (thread.id, uid, msg.seq)
    on conflict (thread_id, user_id) do update set read_seq = greatest(bubble_private.dm_read_state.read_seq, excluded.read_seq);

  output := jsonb_build_object('thread', bubble_private.dm_thread_json(thread.id, uid),
    'message', bubble_private.message_json(msg.id, uid));
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'send_dm' and request_id = p_request;
  return output;
end $$;

-- The conversation with one person, newest message first. Pass the previous page's nextBefore to go further
-- back; a null nextBefore means the start. Works before the first message (thread.id is then null) as long as
-- the two share a bubble, so a new conversation can be opened and composed.
create function public.get_dm(p_user uuid, p_before bigint default null, p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; lim integer := least(greatest(coalesce(p_limit, 30), 1), 50);
  page jsonb; next_before bigint; other record; head jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or p_user = uid then raise exception 'Choose someone else to message.'; end if;
  tid := bubble_private.dm_thread_between(uid, p_user);
  select * into other from bubble_private.profiles where user_id = p_user;
  if other.user_id is null or (tid is null and not bubble_private.share_bubble(uid, p_user)) then
    raise exception 'Person not found.'; end if;

  if tid is null then
    head := jsonb_build_object('id', null, 'other', jsonb_build_object('userId', other.user_id, 'displayName', other.display_name),
      'lastSeq', 0, 'readSeq', 0, 'unread', 0, 'lastMessageAt', null,
      'canSend', bubble_private.can_message(uid, p_user),
      'blockedByMe', exists (select from bubble_private.blocks b where b.blocker_id = uid and b.blocked_id = p_user),
      'lastMessage', null);
    return jsonb_build_object('thread', head, 'messages', '[]'::jsonb, 'nextBefore', null);
  end if;

  select coalesce(jsonb_agg(bubble_private.message_json(x.id, uid) order by x.seq desc), '[]'::jsonb), min(x.seq)
    into page, next_before
    from (select m.id, m.seq from bubble_private.messages m
      where m.thread_id = tid and (p_before is null or m.seq < p_before) order by m.seq desc limit lim) x;
  if next_before is not null and next_before <= 1 then next_before := null; end if;
  return jsonb_build_object('thread', bubble_private.dm_thread_json(tid, uid), 'messages', page, 'nextBefore', next_before);
end $$;

-- Conversations that have at least one message, most recent first, with the unread total across all of them.
create function public.list_dms(p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); ids uuid[]; more boolean;
  last_at timestamptz;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Use a cursor from the previous page.'; end if;
  -- One extra row says whether another page exists.
  select array_agg(x.id order by x.last_message_at desc, x.id desc) into ids
    from (select t.id, t.last_message_at from bubble_private.dm_threads t
      where uid in (t.user_a, t.user_b) and t.last_seq > 0
        and (p_before_at is null or (t.last_message_at, t.id) < (p_before_at, p_before_id))
      order by t.last_message_at desc, t.id desc limit lim + 1) x;
  ids := coalesce(ids, '{}');
  more := cardinality(ids) > lim;
  if more then ids := ids[1:lim]; end if;
  if more then select last_message_at into last_at from bubble_private.dm_threads where id = ids[lim]; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(bubble_private.dm_thread_json(u.id, uid) order by u.n)
      from unnest(ids) with ordinality u(id, n)), '[]'::jsonb),
    'nextCursor', case when more then jsonb_build_object('createdAt', last_at, 'id', ids[lim]) end,
    'unreadTotal', bubble_private.unread_total(uid));
end $$;

-- Moves your read cursor forward to p_seq (never back, never past the newest message).
create function public.mark_read(p_thread uuid, p_seq bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); thread record;
begin
  perform bubble_private.verified_email();
  if p_seq is null or p_seq < 0 then raise exception 'Choose a message to mark as read.'; end if;
  select * into thread from bubble_private.dm_threads where id = p_thread and uid in (user_a, user_b);
  if not found then raise exception 'Conversation not found.'; end if;
  insert into bubble_private.dm_read_state (thread_id, user_id, read_seq) values (thread.id, uid, least(p_seq, thread.last_seq))
    on conflict (thread_id, user_id) do update set read_seq = greatest(bubble_private.dm_read_state.read_seq, excluded.read_seq);
  return jsonb_build_object('thread', bubble_private.dm_thread_json(thread.id, uid), 'unreadTotal', bubble_private.unread_total(uid));
end $$;

-- Blocking stops new messages in both directions and leaves history readable. Unblocking is always allowed.
create function public.set_block(p_user uuid, p_blocked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_blocked is null then raise exception 'Choose block or unblock.'; end if;
  if p_user is null or p_user = uid then raise exception 'Choose someone else to block.'; end if;
  if p_blocked then
    if bubble_private.dm_thread_between(uid, p_user) is null and not bubble_private.share_bubble(uid, p_user)
      then raise exception 'Person not found.'; end if;
    insert into bubble_private.blocks (blocker_id, blocked_id) values (uid, p_user) on conflict do nothing;
  else
    delete from bubble_private.blocks where blocker_id = uid and blocked_id = p_user;
  end if;
  return jsonb_build_object('userId', p_user, 'blockedByMe', p_blocked);
end $$;

-- People you share an active bubble with, for starting a conversation. Includes people you have blocked so you
-- can unblock them.
create function public.list_contacts(p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  return coalesce((select jsonb_agg(jsonb_build_object('userId', c.user_id, 'displayName', c.display_name,
      'bubbles', c.bubbles, 'blockedByMe', c.blocked) order by c.display_name, c.user_id)
    from (select y.user_id, p.display_name, to_jsonb(array_agg(distinct b.name order by b.name)) bubbles,
        exists (select from bubble_private.blocks k where k.blocker_id = uid and k.blocked_id = y.user_id) blocked
      from bubble_private.members x
      join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
      join bubble_private.members y on y.bubble_id = x.bubble_id and y.status = 'active' and y.user_id <> uid
      join bubble_private.profiles p on p.user_id = y.user_id
      where x.user_id = uid and x.status = 'active'
      group by y.user_id, p.display_name
      order by p.display_name, y.user_id limit lim) c), '[]'::jsonb);
end $$;

-- Home now lists direct messages among recent conversations, and reports the unread total ---------------------

-- Each section holds at most p_limit items (1–10). 'actions' are things only this member can do, soonest
-- deadline first, then oldest first; 'actionCount' says how many there are in all. 'recent' lists bubble threads
-- and direct-message conversations by their latest activity, and 'events' the next confirmed gatherings. Every part
-- of the bubble content follows current membership; a conversation stays listed after the last shared bubble.
create or replace function public.get_home(p_limit integer default 5) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); address text := bubble_private.verified_email();
  lim integer := least(greatest(coalesce(p_limit, 5), 1), 10); act jsonb; found_total integer;
begin
  perform bubble_private.require_profile();

  with mine as (
    select b.id, b.name, m.role from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
    where m.user_id = uid and m.status = 'active' and b.status = 'active'),
  raw as (
    select 'invitation' kind, i.id ref, null::uuid bubble_id, b.name bubble_name, i.expires_at due, i.created_at made,
      jsonb_build_object('invitedBy', ip.display_name, 'expiresAt', i.expires_at, 'fromLink', false) extra
    from bubble_private.invitations i
    join bubble_private.bubbles b on b.id = i.bubble_id and b.status = 'active'
    left join bubble_private.profiles ip on ip.user_id = i.invited_by
    where i.email = address and i.status = 'pending' and i.expires_at > now()
    union all
    select 'referral', mine.id, mine.id, mine.name, null, min(r.created_at), jsonb_build_object('count', count(*)::integer)
    from mine join bubble_private.referrals r on r.bubble_id = mine.id and r.status = 'pending'
    where mine.role = 'admin' group by mine.id, mine.name
    union all
    -- A bubble you made that still has only you in it.
    select 'invite', mine.id, mine.id, mine.name, null, (select b.created_at from bubble_private.bubbles b where b.id = mine.id), '{}'::jsonb
    from mine where mine.role = 'admin'
      and (select count(*) from bubble_private.members m where m.bubble_id = mine.id and m.status = 'active') = 1
      and not exists (select from bubble_private.invitations i where i.bubble_id = mine.id and i.status = 'pending' and i.expires_at > now())
    union all
    select 'poll', e.id, e.bubble_id, mine.name, case when e.status = 'confirmed' then e.starts_at end, e.created_at,
      jsonb_build_object('title', e.title, 'pollKind', p.kind)
    from bubble_private.event_occurrences e
    join mine on mine.id = e.bubble_id
    join bubble_private.polls p on p.occurrence_id = e.id and p.closed_at is null
    where ((e.status = 'proposed' and p.kind = 'date')
        or (e.status = 'confirmed' and p.kind = 'choice'
            and e.starts_at + make_interval(mins => coalesce(e.duration_minutes, 0)) >= now()))
      and not exists (select from bubble_private.votes v where v.poll_id = p.id and v.user_id = uid)
    union all
    select 'rsvp', e.id, e.bubble_id, mine.name, e.starts_at, e.created_at,
      jsonb_build_object('title', e.title, 'timeZone', e.time_zone)
    from bubble_private.event_occurrences e join mine on mine.id = e.bubble_id
    where e.status = 'confirmed' and e.starts_at + make_interval(mins => coalesce(e.duration_minutes, 0)) >= now()
      and not exists (select from bubble_private.rsvps r where r.occurrence_id = e.id and r.user_id = uid)),
  ranked as (
    select *, count(*) over ()::integer all_count from raw order by due nulls last, made, kind, ref limit lim)
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', ref, 'bubbleId', bubble_id, 'bubbleName', bubble_name,
      'dueAt', due) || extra order by due nulls last, made, kind, ref), '[]'::jsonb), coalesce(max(all_count), 0)
  into act, found_total from ranked;

  return jsonb_build_object(
    'actions', act,
    'actionCount', found_total,
    'pins', bubble_private.pins_json(uid),
    'unreadMessages', bubble_private.unread_total(uid),
    'recent', coalesce((
      select jsonb_agg(u.item order by u.at desc, u.tie desc)
      from (select w.* from (
        select t.activity_at at, t.id tie, jsonb_build_object('source', 'bubble', 'bubbleId', t.bubble_id,
          'bubbleName', t.name, 'activityAt', t.activity_at, 'post', bubble_private.post_json(t.id, uid)) item
        from (select x.* from (select b.id bubble_id, b.name from bubble_private.members m
            join bubble_private.bubbles b on b.id = m.bubble_id
            where m.user_id = uid and m.status = 'active' and b.status = 'active') mine
          cross join lateral (select p.id, p.activity_at, mine.bubble_id, mine.name from bubble_private.posts p
            where p.bubble_id = mine.bubble_id order by p.activity_at desc, p.id desc limit lim) x
          order by x.activity_at desc, x.id desc limit lim) t
        union all
        select d.last_message_at, d.id, jsonb_build_object('source', 'dm', 'activityAt', d.last_message_at,
          'thread', bubble_private.dm_thread_json(d.id, uid))
        from (select th.id, th.last_message_at from bubble_private.dm_threads th
          where th.last_seq > 0 and uid in (th.user_a, th.user_b)
          order by th.last_message_at desc, th.id desc limit lim) d) w
        order by w.at desc, w.tie desc limit lim) u), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(bubble_private.event_json(e.id, uid, false) order by e.starts_at, e.id)
      from (select o.id, o.starts_at from bubble_private.event_occurrences o
        join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
        join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
        where o.status = 'confirmed' and o.starts_at + make_interval(mins => coalesce(o.duration_minutes, 0)) >= now()
        order by o.starts_at, o.id limit lim) e), '[]'::jsonb));
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.begin_dm_upload(uuid, text, bigint, integer, integer, integer, uuid),
  public.send_dm(uuid, text, uuid, uuid, uuid, uuid[]), public.get_dm(uuid, bigint, integer),
  public.list_dms(timestamptz, uuid, integer), public.mark_read(uuid, bigint), public.set_block(uuid, boolean),
  public.list_contacts(integer)
  from public, anon, authenticated;
grant execute on function
  public.begin_dm_upload(uuid, text, bigint, integer, integer, integer, uuid),
  public.send_dm(uuid, text, uuid, uuid, uuid, uuid[]), public.get_dm(uuid, bigint, integer),
  public.list_dms(timestamptz, uuid, integer), public.mark_read(uuid, bigint), public.set_block(uuid, boolean),
  public.list_contacts(integer)
  to authenticated;
commit;
