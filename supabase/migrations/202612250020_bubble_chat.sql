begin;

-- A group chat for every bubble, and a look each bubble can choose for itself.
--
-- Chat: one conversation per bubble. Members read what was said since they joined, never what a person they have
-- blocked (or who blocked them) wrote. Messages carry up to four files, can answer another message and can be reacted
-- to. An author or a bubble admin can delete one. Reported messages go to the bubble's admins, like posts do.
--
-- Push: one alert per message, dropped for muted bubbles and for anyone who has already read it. Like private
-- messages, chat stays out of the bell; the bubble carries its own unread count.
--
-- Look: a theme, a style for the name, film grain and a cover. Hosts choose it and everyone sees it. The theme is
-- empty until someone picks, and the app then gives the bubble a steady one of its own.

-- Tables -------------------------------------------------------------------------------------------------------

create table bubble_private.bubble_chats (
  bubble_id uuid primary key references bubble_private.bubbles on delete cascade,
  last_seq bigint not null default 0
);

-- seq is assigned while the chat row is locked, so it only ever grows and a read cursor can be a single number.
create table bubble_private.chat_messages (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  seq bigint not null check (seq >= 1),
  sender_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  body text not null default '' check (length(btrim(body)) <= 2000),
  -- Whether it answers something survives the original being deleted, so readers see that it is gone.
  is_answer boolean not null default false,
  reply_to uuid references bubble_private.chat_messages on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (bubble_id, seq)
);
create index on bubble_private.chat_messages (sender_id);
create index on bubble_private.chat_messages (reply_to) where reply_to is not null;

create table bubble_private.chat_reads (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  read_seq bigint not null default 0 check (read_seq >= 0),
  primary key (bubble_id, user_id)
);

alter table bubble_private.bubble_chats enable row level security;
alter table bubble_private.chat_messages enable row level security;
alter table bubble_private.chat_reads enable row level security;
revoke all on bubble_private.bubble_chats, bubble_private.chat_messages, bubble_private.chat_reads
  from public, anon, authenticated;

alter table bubble_private.bubbles
  add column theme text check (theme in ('pearl', 'midnight', 'lagoon', 'cherry', 'moss', 'butter')),
  add column name_style text not null default 'clean' check (name_style in ('clean', 'poster', 'classic')),
  add column grain boolean not null default true,
  add column cover text check (cover in ('candles', 'disco', 'dusk', 'pool', 'photo'));

-- Files belong to the bubble, so the existing upload and reading rules already cover them.
alter table bubble_private.attachments
  add column chat_message_id uuid references bubble_private.chat_messages on delete cascade,
  add column cover_bubble_id uuid unique references bubble_private.bubbles on delete cascade;
alter table bubble_private.attachments drop constraint attachments_one_parent;
alter table bubble_private.attachments add constraint attachments_one_parent
  check (num_nonnulls(post_id, occurrence_id, message_id, chat_message_id, cover_bubble_id) = 1);
alter table bubble_private.attachments add constraint attachments_chat_position_key unique (chat_message_id, position);

alter table bubble_private.reactions
  add column chat_message_id uuid references bubble_private.chat_messages on delete cascade;
alter table bubble_private.reactions drop constraint reactions_check;
alter table bubble_private.reactions add constraint reactions_check
  check (num_nonnulls(post_id, reply_id, message_id, chat_message_id) = 1);
create unique index on bubble_private.reactions (chat_message_id, user_id, reaction) where chat_message_id is not null;

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat'));

alter table bubble_private.reports drop constraint reports_kind_check;
alter table bubble_private.reports add constraint reports_kind_check check (kind in ('post', 'reply', 'message', 'chat'));
alter table bubble_private.reports
  add column chat_message_id uuid references bubble_private.chat_messages on delete set null;

-- Helpers (not exposed) ------------------------------------------------------------------------------------------

-- What one member can read: said since they joined, by someone neither of them has blocked.
create function bubble_private.can_read_chat(p_message bubble_private.chat_messages, p_viewer uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.members m where m.bubble_id = p_message.bubble_id and m.user_id = p_viewer
      and m.status = 'active' and p_message.created_at >= m.joined_at)
    and not bubble_private.is_blocked(p_viewer, p_message.sender_id);
$$;

create function bubble_private.chat_reactions_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('reaction', t.reaction, 'count', t.n, 'mine', t.mine) order by t.reaction), '[]'::jsonb)
  from (select r.reaction, count(*)::integer as n, bool_or(r.user_id = p_viewer) as mine
        from bubble_private.reactions r where r.chat_message_id = p_message group by r.reaction) t;
$$;

create function bubble_private.media_json(m bubble_private.media_objects) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'path', m.object_key, 'contentType', m.content_type, 'byteSize', m.byte_size,
    'durationMs', m.duration_ms, 'width', m.width, 'height', m.height);
$$;

create function bubble_private.chat_message_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'bubbleId', c.bubble_id, 'seq', c.seq, 'senderId', c.sender_id,
    'senderName', pr.display_name, 'body', c.body, 'createdAt', c.created_at,
    'replyTo', case when c.is_answer then coalesce((select jsonb_build_object('id', o.id, 'senderName', op.display_name,
        'excerpt', left(regexp_replace(o.body, '\s+', ' ', 'g'), 140))
      from bubble_private.chat_messages o join bubble_private.profiles op on op.user_id = o.sender_id
      where o.id = c.reply_to and bubble_private.can_read_chat(o, p_viewer)),
      jsonb_build_object('id', null, 'senderName', null, 'excerpt', null)) end,
    'reactions', bubble_private.chat_reactions_json(c.id, p_viewer),
    'attachments', coalesce((select jsonb_agg(bubble_private.media_json(m) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
      where t.chat_message_id = c.id), '[]'::jsonb))
  from bubble_private.chat_messages c join bubble_private.profiles pr on pr.user_id = c.sender_id
  where c.id = p_message;
$$;

create function bubble_private.chat_unread(p_bubble uuid, p_viewer uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from bubble_private.chat_messages c
    where c.bubble_id = p_bubble and c.sender_id <> p_viewer and bubble_private.can_read_chat(c, p_viewer)
      and c.seq > coalesce((select r.read_seq from bubble_private.chat_reads r
        where r.bubble_id = p_bubble and r.user_id = p_viewer), 0);
$$;

-- How much of a bubble's chat is unread, and the last thing said that the viewer can see.
create function bubble_private.chat_summary(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('unread', bubble_private.chat_unread(p_bubble, p_viewer),
    'last', (select jsonb_build_object('at', c.created_at, 'text', left(regexp_replace(c.body, '\s+', ' ', 'g'), 140),
        'attachmentCount', (select count(*)::integer from bubble_private.attachments a where a.chat_message_id = c.id),
        'mine', c.sender_id = p_viewer,
        'actor', jsonb_build_object('userId', c.sender_id, 'displayName', pr.display_name))
      from bubble_private.chat_messages c join bubble_private.profiles pr on pr.user_id = c.sender_id
      where c.bubble_id = p_bubble and bubble_private.can_read_chat(c, p_viewer) order by c.seq desc limit 1));
$$;

-- A photo cover whose file is gone (its owner deleted their account) reads as no cover.
create function bubble_private.look_json(p_bubble uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('theme', b.theme, 'nameStyle', b.name_style, 'grain', b.grain,
    'cover', case when b.cover = 'photo' and m.id is null then null else b.cover end,
    'photo', case when b.cover = 'photo' and m.id is not null then bubble_private.media_json(m) end)
  from bubble_private.bubbles b
  left join bubble_private.attachments a on a.cover_bubble_id = b.id
  left join bubble_private.media_objects m on m.id = a.media_id
  where b.id = p_bubble;
$$;

-- The chat message, if the caller can read it now.
create function bubble_private.require_chat_message(p_message uuid) returns bubble_private.chat_messages
language plpgsql stable set search_path = '' as $$
declare msg bubble_private.chat_messages;
begin
  select * into msg from bubble_private.chat_messages c where c.id = p_message;
  if msg.id is null or not bubble_private.can_read_chat(msg, auth.uid())
      or not exists (select from bubble_private.bubbles b where b.id = msg.bubble_id and b.status = 'active') then
    raise exception 'Message not found.'; end if;
  return msg;
end $$;

create or replace function bubble_private.bubble_json(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'description', b.description, 'look', bubble_private.look_json(b.id),
    'role', (select m.role from bubble_private.members m where m.bubble_id = b.id and m.user_id = p_viewer),
    'members', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'displayName', p.display_name,
        'role', m.role) order by p.display_name, m.user_id)
      from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
      where m.bubble_id = b.id and m.status = 'active'), '[]'::jsonb),
    'invitations', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'email', i.email, 'name', ip.display_name,
          'kind', case when i.invited_user is not null then 'person' when i.email is null then 'link' else 'email' end,
          'expiresAt', i.expires_at) order by i.created_at, i.id)
      from bubble_private.invitations i left join bubble_private.profiles ip on ip.user_id = i.invited_user
      where i.bubble_id = b.id and i.status = 'pending' and i.expires_at > now()), '[]'::jsonb) else '[]'::jsonb end,
    'inviteReplies', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'name', rp.display_name, 'reason', i.decline_reason, 'at', i.resolved_at)
        order by i.resolved_at desc, i.id)
      from bubble_private.invitations i left join bubble_private.profiles rp on rp.user_id = i.responder_id
      where i.bubble_id = b.id and i.status = 'declined' and i.resolved_at > now() - interval '30 days'),
      '[]'::jsonb) else '[]'::jsonb end,
    'referrals', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', r.id, 'email', r.email, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

-- Client RPCs ----------------------------------------------------------------------------------------------------

-- Sends one message to a bubble and returns it. A retry with the same request id returns the original. p_media lists
-- ready uploads for this bubble (see begin_upload) in display order.
create function public.send_chat(p_bubble uuid, p_body text, p_request uuid, p_reply_to uuid default null,
  p_media uuid[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; output jsonb; msg bubble_private.chat_messages; original bubble_private.chat_messages; next_seq bigint;
  uid uuid := auth.uid(); new_body text := btrim(coalesce(p_body, '')); media uuid[] := coalesce(p_media, '{}');
  media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
    raise exception 'Use 1–2000 characters for a message.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files in a message.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  select * into claim from bubble_private.claim_request('send_chat', p_request,
    jsonb_build_object('bubble', p_bubble, 'body', new_body, 'replyTo', p_reply_to, 'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;

  if p_reply_to is not null then
    original := bubble_private.require_chat_message(p_reply_to);
    if original.bubble_id <> p_bubble then raise exception 'Message not found.'; end if;
  end if;
  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = uid and m.bubble_id = p_bubble and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;

  insert into bubble_private.bubble_chats (bubble_id, last_seq) values (p_bubble, 1)
    on conflict (bubble_id) do update set last_seq = bubble_private.bubble_chats.last_seq + 1
    returning last_seq into next_seq;
  insert into bubble_private.chat_messages (bubble_id, seq, sender_id, body, is_answer, reply_to)
    values (p_bubble, next_seq, uid, new_body, p_reply_to is not null, p_reply_to) returning * into msg;
  insert into bubble_private.attachments (media_id, chat_message_id, position)
    select t.id, msg.id, (t.n - 1)::smallint from unnest(media) with ordinality as t(id, n);
  -- Writing in a chat means you have seen it.
  insert into bubble_private.chat_reads (bubble_id, user_id, read_seq) values (p_bubble, uid, next_seq)
    on conflict (bubble_id, user_id) do update set read_seq = greatest(bubble_private.chat_reads.read_seq, excluded.read_seq);

  output := bubble_private.chat_message_json(msg.id, uid);
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'send_chat' and request_id = p_request;
  return output;
end $$;

-- A bubble's chat, newest first. Pass nextBefore back for older messages; null means the start.
create function public.get_chat(p_bubble uuid, p_before bigint default null, p_limit integer default 40) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 40), 1), 100); page jsonb; oldest bigint;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  select coalesce(jsonb_agg(bubble_private.chat_message_json(x.id, uid) order by x.seq desc), '[]'::jsonb), min(x.seq)
    into page, oldest
    from (select c.id, c.seq from bubble_private.chat_messages c
      where c.bubble_id = p_bubble and (p_before is null or c.seq < p_before) and bubble_private.can_read_chat(c, uid)
      order by c.seq desc limit lim) x;
  return jsonb_build_object('messages', page,
    'nextBefore', case when exists (select from bubble_private.chat_messages c
      where c.bubble_id = p_bubble and c.seq < oldest and bubble_private.can_read_chat(c, uid)) then oldest end,
    'readSeq', coalesce((select r.read_seq from bubble_private.chat_reads r where r.bubble_id = p_bubble and r.user_id = uid), 0),
    'unread', bubble_private.chat_unread(p_bubble, uid));
end $$;

-- Moves your read cursor forward (never back, never past the newest message). Returns what is still unread.
create function public.mark_chat_read(p_bubble uuid, p_seq bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); newest bigint; left_over integer;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if p_seq is null or p_seq < 0 then raise exception 'Choose a message to mark as read.'; end if;
  select c.last_seq into newest from bubble_private.bubble_chats c where c.bubble_id = p_bubble;
  insert into bubble_private.chat_reads (bubble_id, user_id, read_seq) values (p_bubble, uid, least(p_seq, coalesce(newest, 0)))
    on conflict (bubble_id, user_id) do update set read_seq = greatest(bubble_private.chat_reads.read_seq, excluded.read_seq);
  left_over := bubble_private.chat_unread(p_bubble, uid);
  if left_over = 0 then
    update bubble_private.notifications n set read_at = now()
      where n.user_id = uid and n.kind = 'chat' and n.bubble_id = p_bubble and n.read_at is null;
  end if;
  perform bubble_private.signal_user(uid, 'chat', p_bubble);
  return left_over;
end $$;

create function public.delete_chat_message(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare msg bubble_private.chat_messages;
begin
  perform bubble_private.verified_email();
  msg := bubble_private.require_chat_message(p_message);
  if msg.sender_id <> auth.uid() and not bubble_private.is_admin(msg.bubble_id, auth.uid()) then
    raise exception 'Only the author or a bubble admin can delete a message.'; end if;
  delete from bubble_private.chat_messages where id = p_message;
end $$;

-- Sets one reaction on a chat message, and is safe to repeat. Returns its updated reactions. Notifies nobody.
create function public.set_chat_reaction(p_message uuid, p_reaction text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare msg bubble_private.chat_messages;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_reaction is null or p_reaction not in ('like', 'love', 'laugh', 'wow', 'sad', 'celebrate') then
    raise exception 'Choose a reaction.'; end if;
  msg := bubble_private.require_chat_message(p_message);
  if p_on then
    insert into bubble_private.reactions (chat_message_id, user_id, reaction) values (p_message, auth.uid(), p_reaction)
      on conflict (chat_message_id, user_id, reaction) where chat_message_id is not null do nothing;
  else
    delete from bubble_private.reactions where user_id = auth.uid() and reaction = p_reaction and chat_message_id = p_message;
  end if;
  perform bubble_private.signal_bubble(msg.bubble_id, 'chat');
  return bubble_private.chat_reactions_json(p_message, auth.uid());
end $$;

-- Reports a chat message to the bubble's admins. Safe to repeat.
create function public.report_chat_message(p_message uuid, p_reason text, p_detail text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); msg bubble_private.chat_messages; rid uuid; admin_id uuid; note text := btrim(coalesce(p_detail, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'other') then
    raise exception 'Choose a reason.'; end if;
  if length(note) > 500 then raise exception 'Use up to 500 characters of detail.'; end if;
  msg := bubble_private.require_chat_message(p_message);
  if msg.sender_id = uid then raise exception 'You can’t report your own message.'; end if;
  select x.id into rid from bubble_private.reports x
    where x.reporter_id = uid and x.target_key = 'chat:' || p_message and x.status = 'open';
  if rid is not null then return jsonb_build_object('id', rid, 'status', 'received'); end if;
  if (select count(*) from bubble_private.reports x where x.reporter_id = uid and x.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have sent a lot of reports today. Try again tomorrow.'; end if;
  insert into bubble_private.reports (kind, reporter_id, author_id, bubble_id, chat_message_id, target_key, reason, detail, excerpt)
    values ('chat', uid, msg.sender_id, msg.bubble_id, p_message, 'chat:' || p_message, p_reason, note, left(msg.body, 300))
    returning id into rid;
  for admin_id in select m.user_id from bubble_private.members m
      where m.bubble_id = msg.bubble_id and m.status = 'active' and m.role = 'admin' and m.user_id <> uid loop
    perform bubble_private.signal_user(admin_id, 'members', msg.bubble_id);
  end loop;
  return jsonb_build_object('id', rid, 'status', 'received');
end $$;

-- Hosts choose how a bubble looks. A 'photo' cover takes a ready photo upload the first time; leave p_photo out to
-- keep the one it has. Any other cover lets go of the old photo.
create function public.set_bubble_look(p_bubble uuid, p_theme text, p_name_style text, p_grain boolean, p_cover text,
  p_photo uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can change how it looks.'; end if;
  if p_theme is not null and p_theme not in ('pearl', 'midnight', 'lagoon', 'cherry', 'moss', 'butter') then
    raise exception 'Choose a theme.'; end if;
  if p_name_style is null or p_name_style not in ('clean', 'poster', 'classic') then raise exception 'Choose a name style.'; end if;
  if p_grain is null then raise exception 'Choose film grain on or off.'; end if;
  if p_cover is not null and p_cover not in ('candles', 'disco', 'dusk', 'pool', 'photo') then raise exception 'Choose a cover.'; end if;
  if p_photo is not null and p_cover is distinct from 'photo' then raise exception 'Choose a cover.'; end if;

  if p_photo is not null and not exists (select from bubble_private.attachments a
      where a.media_id = p_photo and a.cover_bubble_id = p_bubble) then
    if not exists (select from bubble_private.media_objects m where m.id = p_photo and m.owner_id = uid and m.bubble_id = p_bubble
        and m.state = 'ready' and m.content_type like 'image/%'
        and not exists (select from bubble_private.attachments a where a.media_id = m.id)) then
      raise exception 'Choose a photo that finished uploading.'; end if;
    delete from bubble_private.attachments where cover_bubble_id = p_bubble;
    insert into bubble_private.attachments (media_id, cover_bubble_id, position) values (p_photo, p_bubble, 0);
  elsif p_cover = 'photo' and not exists (select from bubble_private.attachments where cover_bubble_id = p_bubble) then
    raise exception 'Choose a photo for the cover.';
  elsif p_cover is distinct from 'photo' then
    delete from bubble_private.attachments where cover_bubble_id = p_bubble;
  end if;
  update bubble_private.bubbles set theme = p_theme, name_style = p_name_style, grain = p_grain, cover = p_cover
    where id = p_bubble;
  return bubble_private.look_json(p_bubble);
end $$;

-- Live updates and alerts -------------------------------------------------------------------------------------------

create function bubble_private.chat_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid; bid uuid := case when tg_op = 'DELETE' then old.bubble_id else new.bubble_id end;
begin
  if tg_op = 'INSERT' then
    for target in select m.user_id from bubble_private.members m
        where m.bubble_id = bid and m.status = 'active' and m.user_id <> new.sender_id
          and not bubble_private.is_blocked(m.user_id, new.sender_id) loop
      perform bubble_private.notify(target, 'chat', 'chat:' || bid, 'chat:' || new.id, true, bid, new.sender_id,
        null, null, null, null, null);
    end loop;
  end if;
  perform bubble_private.signal_bubble(bid, 'chat');
  return null;
end $$;
create trigger chat_messages_changed after insert or delete on bubble_private.chat_messages
  for each row execute function bubble_private.chat_changed();

-- Same as before, with chat added ------------------------------------------------------------------------------------

create or replace function bubble_private.notification_visible(n bubble_private.notifications) returns boolean
language sql stable security definer set search_path = '' as $$
  select case n.kind
    when 'invitation' then exists (select from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id and b.status = 'active'
      join auth.users u on u.id = n.user_id
      where i.id = n.invitation_id and i.status = 'pending' and i.expires_at > now()
        and i.email = lower(btrim(u.email)) and u.email_confirmed_at is not null)
    when 'reply' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'reaction' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.reactions r
        where r.user_id = n.actor_id and (r.reply_id = n.reply_id or (n.reply_id is null and r.post_id = n.post_id)))
    when 'member_joined' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and bubble_private.is_active_member(n.bubble_id, n.actor_id)
    when 'event_created' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e where e.id = n.event_id and e.status <> 'cancelled')
    when 'reminder' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e
        where e.id = n.event_id and e.status = 'confirmed' and e.starts_at > now())
      and not exists (select from bubble_private.rsvps r
        where r.occurrence_id = n.event_id and r.user_id = n.user_id and r.response = 'no')
    when 'message' then exists (select from bubble_private.dm_threads t
      where t.id = n.thread_id and n.user_id in (t.user_a, t.user_b))
    when 'chat' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    else false
  end;
$$;

create or replace function public.list_notifications(p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 30), 1), 50); ids uuid[]; more boolean;
  last_at timestamptz;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Use a cursor from the previous page.'; end if;
  select array_agg(x.id order by x.created_at desc, x.id desc) into ids
    from (select n.id, n.created_at from bubble_private.notifications n
      where n.user_id = uid and n.kind not in ('message', 'chat') and bubble_private.notification_visible(n)
        and (p_before_at is null or (n.created_at, n.id) < (p_before_at, p_before_id))
      order by n.created_at desc, n.id desc limit lim + 1) x;
  ids := coalesce(ids, '{}');
  more := cardinality(ids) > lim;
  if more then ids := ids[1:lim]; end if;
  if more then select created_at into last_at from bubble_private.notifications where id = ids[lim]; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(bubble_private.notification_json(n) order by u.k)
      from unnest(ids) with ordinality u(id, k) join bubble_private.notifications n on n.id = u.id), '[]'::jsonb),
    'nextCursor', case when more then jsonb_build_object('createdAt', last_at, 'id', ids[lim]) end,
    'unread', public.notification_count());
end $$;

create or replace function public.notification_count() returns integer
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  return (select count(*)::integer from (select n.id from bubble_private.notifications n
    where n.user_id = uid and n.kind not in ('message', 'chat') and n.read_at is null and bubble_private.notification_visible(n) limit 100) c);
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  update bubble_private.notifications n set read_at = now()
    where n.user_id = uid and n.read_at is null and (p_ids is null and n.kind not in ('message', 'chat') or n.id = any (p_ids));
  perform bubble_private.signal_user(uid, 'notifications');
  return public.notification_count();
end $$;

create or replace function public.claim_push_jobs(p_limit integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j record; n bubble_private.notifications; tokens text[]; result jsonb := '[]'::jsonb;
begin
  for j in
    with due as (select id from bubble_private.push_jobs
        where status = 'pending' and run_at <= now() order by run_at, id
        limit least(greatest(coalesce(p_limit, 20), 1), 100) for update skip locked)
    update bubble_private.push_jobs p set attempts = p.attempts + 1, run_at = now() + interval '2 minutes'
      from due where p.id = due.id returning p.*
  loop
    select * into n from bubble_private.notifications where id = j.notification_id;
    select coalesce(array_agg(d.token), '{}') into tokens from bubble_private.device_tokens d where d.user_id = j.user_id;
    if n.id is null or n.read_at is not null or not bubble_private.notification_visible(n) or cardinality(tokens) = 0
        or bubble_private.is_muted(j.user_id, n.bubble_id) then
      update bubble_private.push_jobs set status = 'dead', last_error = 'cancelled' where id = j.id;
      continue;
    end if;
    result := result || jsonb_build_object('jobId', j.id, 'tokens', to_jsonb(tokens), 'title', 'Bubble',
      'body', case n.kind
        when 'invitation' then 'You have a new invitation.'
        when 'message' then 'You have a new message.'
        when 'chat' then 'New messages in one of your bubbles.'
        when 'reply' then 'Someone replied to you.'
        when 'reaction' then 'Someone reacted to you.'
        when 'member_joined' then 'Someone new joined your bubble.'
        when 'event_created' then 'A new get-together was planned.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind = 'chat' then n.bubble_id end)));
  end loop;
  return result;
end $$;

create or replace function public.list_bubble_activity() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  return coalesce((
    with mine as (
      select m.bubble_id from bubble_private.members m
      join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
      where m.user_id = uid and m.status = 'active'),
    fresh as (
      select i.bubble_id, count(*)::integer n
      from bubble_private.catch_up_items(uid) i
      left join bubble_private.bubble_seen s on s.user_id = uid and s.bubble_id = i.bubble_id
      where s.seen_at is null or i.at > s.seen_at
      group by i.bubble_id)
    select jsonb_agg(jsonb_build_object(
      'bubbleId', mine.bubble_id,
      'unread', coalesce(fresh.n, 0),
      'chat', bubble_private.chat_summary(mine.bubble_id, uid),
      'last', case when l.at is null then null else jsonb_build_object(
        'at', l.at, 'kind', l.kind, 'postKind', l.post_kind, 'text', l.preview,
        'mine', l.actor_id = uid, 'actor', jsonb_build_object('userId', l.actor_id, 'displayName', pr.display_name)) end))
    from mine
    left join fresh on fresh.bubble_id = mine.bubble_id
    left join lateral (
      select * from (
        select 'post' kind, p.id, p.created_at at, p.author_id actor_id, p.kind post_kind,
          left(case when p.kind = 'activity' then a.title else regexp_replace(p.body, '\s+', ' ', 'g') end, 140) preview
        from bubble_private.posts p left join bubble_private.activities a on a.post_id = p.id
        where p.bubble_id = mine.bubble_id and not bubble_private.is_blocked(uid, p.author_id)
        union all
        select 'event', e.id, e.created_at, e.organizer_id, null, left(e.title, 140)
        from bubble_private.event_occurrences e
        where e.bubble_id = mine.bubble_id and e.status <> 'cancelled' and (e.series_id is null or e.number = 1)
          and not bubble_private.is_blocked(uid, e.organizer_id)) x
      order by x.at desc, x.id desc limit 1) l on true
    left join bubble_private.profiles pr on pr.user_id = l.actor_id), '[]'::jsonb);
end $$;

create or replace function public.list_reports(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can see reports.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'reason', r.reason, 'detail', r.detail,
      'excerpt', coalesce(case r.kind when 'post' then (select p.body from bubble_private.posts p where p.id = r.post_id)
        when 'chat' then (select c.body from bubble_private.chat_messages c where c.id = r.chat_message_id)
        else (select x.body from bubble_private.replies x where x.id = r.reply_id) end, r.excerpt),
      'postId', coalesce(r.post_id, (select x.post_id from bubble_private.replies x where x.id = r.reply_id)),
      'replyId', r.reply_id, 'createdAt', r.created_at,
      'author', (select jsonb_build_object('userId', a.user_id, 'displayName', a.display_name)
        from bubble_private.profiles a where a.user_id = r.author_id)) order by r.created_at, r.id)
    from bubble_private.reports r
    where r.bubble_id = p_bubble and r.status = 'open' and r.kind in ('post', 'reply', 'chat')
      and (r.post_id is not null or r.reply_id is not null or r.chat_message_id is not null)), '[]'::jsonb);
end $$;

create or replace function public.resolve_report(p_report uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare r bubble_private.reports;
begin
  perform bubble_private.verified_email();
  if p_action is null or p_action not in ('remove', 'dismiss') then raise exception 'Choose remove or keep.'; end if;
  select * into r from bubble_private.reports where id = p_report and kind in ('post', 'reply', 'chat');
  if not found then raise exception 'Report not found.'; end if;
  perform bubble_private.lock_bubble(r.bubble_id);
  if not bubble_private.is_admin(r.bubble_id, auth.uid()) then raise exception 'Only a bubble admin can review reports.'; end if;
  if r.status <> 'open' then return; end if;
  if p_action = 'remove' then
    if r.post_id is not null then delete from bubble_private.posts where id = r.post_id;
    elsif r.reply_id is not null then delete from bubble_private.replies where id = r.reply_id;
    elsif r.chat_message_id is not null then delete from bubble_private.chat_messages where id = r.chat_message_id; end if;
  end if;
  update bubble_private.reports set status = case when p_action = 'remove' then 'actioned' else 'dismissed' end,
      resolved_at = now(), resolved_by = auth.uid()
    where target_key = r.target_key and status = 'open';
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;
revoke all on function public.send_chat(uuid, text, uuid, uuid, uuid[]), public.get_chat(uuid, bigint, integer),
  public.mark_chat_read(uuid, bigint), public.delete_chat_message(uuid), public.set_chat_reaction(uuid, text, boolean),
  public.report_chat_message(uuid, text, text), public.set_bubble_look(uuid, text, text, boolean, text, uuid)
  from public, anon, authenticated;
grant execute on function public.send_chat(uuid, text, uuid, uuid, uuid[]), public.get_chat(uuid, bigint, integer),
  public.mark_chat_read(uuid, bigint), public.delete_chat_message(uuid), public.set_chat_reaction(uuid, text, boolean),
  public.report_chat_message(uuid, text, text), public.set_bubble_look(uuid, text, text, boolean, text, uuid)
  to authenticated;
commit;
