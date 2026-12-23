begin;

-- Connections and introductions.
--
-- Two people are connected when they share an active bubble (computed, nothing stored) or when a third person
-- introduced them and both said yes (a stored edge that outlives any bubble). Messaging and "add to a bubble"
-- follow this combined definition. A connection made by introduction can be removed from the conversation; one
-- that comes from a shared bubble ends when the bubble no longer is shared.
--
-- An introduction needs both people to accept. If either declines, nothing happens and the introducer is not told
-- who declined; asking again for the same pair within 30 days is quietly ignored so a "no" is respected.

create table bubble_private.connections (
  user_a uuid not null references bubble_private.profiles(user_id) on delete cascade,
  user_b uuid not null references bubble_private.profiles(user_id) on delete cascade,
  introduced_by uuid references bubble_private.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index on bubble_private.connections (user_b);

create table bubble_private.introductions (
  id uuid primary key default gen_random_uuid(),
  introducer_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  user_a uuid not null references bubble_private.profiles(user_id) on delete cascade,
  user_b uuid not null references bubble_private.profiles(user_id) on delete cascade,
  a_response text check (a_response in ('accepted', 'declined')),
  b_response text check (b_response in ('accepted', 'declined')),
  status text not null default 'pending' check (status in ('pending', 'connected', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  decided_at timestamptz,
  check (user_a < user_b),
  check (introducer_id <> user_a and introducer_id <> user_b)
);
create unique index on bubble_private.introductions (user_a, user_b) where status = 'pending';
create index on bubble_private.introductions (introducer_id) where status = 'pending';
create index on bubble_private.introductions (user_b) where status = 'pending';
create index on bubble_private.introductions (user_a) where status = 'pending';

alter table bubble_private.connections enable row level security;
alter table bubble_private.introductions enable row level security;
revoke all on bubble_private.connections, bubble_private.introductions from public, anon, authenticated;

-- Helpers (not exposed) ----------------------------------------------------------------------------------

create function bubble_private.connected(p_a uuid, p_b uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_a <> p_b and (bubble_private.share_bubble(p_a, p_b)
    or exists (select from bubble_private.connections c where c.user_a = least(p_a, p_b) and c.user_b = greatest(p_a, p_b)));
$$;

-- Everyone connected to the person, by either route.
create function bubble_private.connections_of(p_user uuid) returns setof uuid
language sql stable set search_path = '' as $$
  select y.user_id from bubble_private.members x
    join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
    join bubble_private.members y on y.bubble_id = x.bubble_id and y.status = 'active' and y.user_id <> p_user
    where x.user_id = p_user and x.status = 'active'
  union
  select case when c.user_a = p_user then c.user_b else c.user_a end
    from bubble_private.connections c where p_user in (c.user_a, c.user_b);
$$;

create or replace function bubble_private.can_message(p_from uuid, p_to uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_from <> p_to and bubble_private.connected(p_from, p_to) and not bubble_private.is_blocked(p_from, p_to);
$$;

-- The conversation header now says whether the connection came from an introduction, which is the only kind
-- that can be removed from the conversation.
create or replace function bubble_private.dm_thread_json(p_thread uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id,
    'other', jsonb_build_object('userId', o.user_id, 'displayName', o.display_name),
    'lastSeq', t.last_seq, 'readSeq', coalesce(rs.read_seq, 0), 'unread', t.last_seq - coalesce(rs.read_seq, 0),
    'lastMessageAt', t.last_message_at,
    'canSend', bubble_private.can_message(p_viewer, o.user_id),
    'blockedByMe', exists (select from bubble_private.blocks b where b.blocker_id = p_viewer and b.blocked_id = o.user_id),
    'introduced', exists (select from bubble_private.connections c
      where c.user_a = least(p_viewer, o.user_id) and c.user_b = greatest(p_viewer, o.user_id)),
    'lastMessage', (select jsonb_build_object('senderId', m.sender_id, 'body', left(m.body, 200),
        'attachmentCount', (select count(*)::integer from bubble_private.attachments a where a.message_id = m.id),
        'createdAt', m.created_at)
      from bubble_private.messages m where m.thread_id = t.id and m.seq = t.last_seq))
  from bubble_private.dm_threads t
  join bubble_private.profiles o on o.user_id = case when t.user_a = p_viewer then t.user_b else t.user_a end
  left join bubble_private.dm_read_state rs on rs.thread_id = t.id and rs.user_id = p_viewer
  where t.id = p_thread and p_viewer in (t.user_a, t.user_b);
$$;

-- Conversations, blocking and contacts now follow connections --------------------------------------------

create or replace function public.get_dm(p_user uuid, p_before bigint default null, p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; lim integer := least(greatest(coalesce(p_limit, 30), 1), 50);
  page jsonb; next_before bigint; other record; head jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or p_user = uid then raise exception 'Choose someone else to message.'; end if;
  tid := bubble_private.dm_thread_between(uid, p_user);
  select * into other from bubble_private.profiles where user_id = p_user;
  if other.user_id is null or (tid is null and not bubble_private.connected(uid, p_user)) then
    raise exception 'Person not found.'; end if;

  if tid is null then
    head := jsonb_build_object('id', null, 'other', jsonb_build_object('userId', other.user_id, 'displayName', other.display_name),
      'lastSeq', 0, 'readSeq', 0, 'unread', 0, 'lastMessageAt', null,
      'canSend', bubble_private.can_message(uid, p_user),
      'blockedByMe', exists (select from bubble_private.blocks b where b.blocker_id = uid and b.blocked_id = p_user),
      'introduced', exists (select from bubble_private.connections c
        where c.user_a = least(uid, p_user) and c.user_b = greatest(uid, p_user)),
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

create or replace function public.set_block(p_user uuid, p_blocked boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_blocked is null then raise exception 'Choose block or unblock.'; end if;
  if p_user is null or p_user = uid then raise exception 'Choose someone else to block.'; end if;
  if p_blocked then
    if bubble_private.dm_thread_between(uid, p_user) is null and not bubble_private.connected(uid, p_user)
      then raise exception 'Person not found.'; end if;
    insert into bubble_private.blocks (blocker_id, blocked_id) values (uid, p_user) on conflict do nothing;
  else
    delete from bubble_private.blocks where blocker_id = uid and blocked_id = p_user;
  end if;
  return jsonb_build_object('userId', p_user, 'blockedByMe', p_blocked);
end $$;

-- People you are connected to, for starting a conversation. Includes people you have blocked so you can unblock
-- them. 'bubbles' lists the shared bubbles and is empty for someone you only know through an introduction.
create or replace function public.list_contacts(p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  return coalesce((select jsonb_agg(jsonb_build_object('userId', c.user_id, 'displayName', c.display_name,
      'bubbles', c.bubbles, 'blockedByMe', c.blocked) order by c.display_name, c.user_id)
    from (select p.user_id, p.display_name,
        coalesce((select to_jsonb(array_agg(distinct b.name order by b.name))
          from bubble_private.members x
          join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
          join bubble_private.members y on y.bubble_id = x.bubble_id and y.status = 'active' and y.user_id = p.user_id
          where x.user_id = uid and x.status = 'active'), '[]'::jsonb) bubbles,
        exists (select from bubble_private.blocks k where k.blocker_id = uid and k.blocked_id = p.user_id) blocked
      from bubble_private.connections_of(uid) o(user_id)
      join bubble_private.profiles p on p.user_id = o.user_id
      order by p.display_name, p.user_id limit lim) c), '[]'::jsonb);
end $$;

-- Introductions ------------------------------------------------------------------------------------------

-- Connections of yours who could be introduced to p_user: not already connected to them, nobody blocked, and no
-- introduction already waiting. Only offered from a conversation you could send in.
create function public.list_introduction_candidates(p_user uuid, p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or not bubble_private.can_message(uid, p_user) then raise exception 'Person not found.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('userId', c.user_id, 'displayName', c.display_name)
      order by c.display_name, c.user_id)
    from (select p.user_id, p.display_name from bubble_private.connections_of(uid) o(user_id)
      join bubble_private.profiles p on p.user_id = o.user_id
      where o.user_id <> p_user
        and not bubble_private.is_blocked(uid, o.user_id)
        and not bubble_private.is_blocked(p_user, o.user_id)
        and not bubble_private.connected(p_user, o.user_id)
        and not exists (select from bubble_private.introductions i
          where i.status = 'pending' and i.expires_at > now()
            and i.user_a = least(p_user, o.user_id) and i.user_b = greatest(p_user, o.user_id))
      order by p.display_name, p.user_id limit lim) c), '[]'::jsonb);
end $$;

-- You are connected to both people and ask to connect them with each other. Both must accept.
create function public.introduce(p_user uuid, p_other uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); a uuid := least(p_user, p_other); b uuid := greatest(p_user, p_other); found_id uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or p_other is null or p_user = p_other or uid in (p_user, p_other)
    then raise exception 'Choose two other people to introduce.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('introduce:' || uid::text, 0));
  if not bubble_private.can_message(uid, p_user) or not bubble_private.can_message(uid, p_other)
    then raise exception 'You can only introduce people you’re connected with.'; end if;
  if bubble_private.is_blocked(p_user, p_other) then raise exception 'You can’t introduce these two people.'; end if;
  if bubble_private.connected(p_user, p_other) then raise exception 'They’re already connected.'; end if;

  update bubble_private.introductions set status = 'expired', decided_at = now()
    where user_a = a and user_b = b and status = 'pending' and expires_at <= now();
  select id into found_id from bubble_private.introductions where user_a = a and user_b = b and status = 'pending';
  if found_id is not null then return jsonb_build_object('id', found_id, 'status', 'pending'); end if;
  -- A recent "no" is respected without telling the introducer.
  if exists (select from bubble_private.introductions where user_a = a and user_b = b and status = 'declined'
      and decided_at > now() - interval '30 days')
    then return jsonb_build_object('id', null, 'status', 'pending'); end if;
  if (select count(*) from bubble_private.introductions
      where introducer_id = uid and status = 'pending' and expires_at > now()) >= 10
    then raise exception 'You have too many pending introductions. Wait for some to be answered.'; end if;

  insert into bubble_private.introductions (introducer_id, user_a, user_b) values (uid, a, b) returning id into found_id;
  perform bubble_private.signal_user(a, 'introductions');
  perform bubble_private.signal_user(b, 'introductions');
  return jsonb_build_object('id', found_id, 'status', 'pending');
end $$;

-- Introductions waiting for your answer, newest first.
create function public.list_introductions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'createdAt', i.created_at, 'expiresAt', i.expires_at,
      'introducedBy', jsonb_build_object('userId', ip.user_id, 'displayName', ip.display_name),
      'person', jsonb_build_object('userId', op.user_id, 'displayName', op.display_name))
      order by i.created_at desc, i.id desc)
    from bubble_private.introductions i
    join bubble_private.profiles ip on ip.user_id = i.introducer_id
    join bubble_private.profiles op on op.user_id = case when i.user_a = uid then i.user_b else i.user_a end
    where uid in (i.user_a, i.user_b) and i.status = 'pending' and i.expires_at > now()
      and case when i.user_a = uid then i.a_response else i.b_response end is null
      and not bubble_private.is_blocked(uid, op.user_id)
      and not bubble_private.connected(uid, op.user_id)), '[]'::jsonb);
end $$;

-- Your answer. Accepting only connects you once the other person has accepted too; declining ends it. Answering
-- again after accepting changes nothing.
create function public.respond_to_introduction(p_introduction uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); intro bubble_private.introductions; other uuid; mine text; theirs text;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_accept is null then raise exception 'Choose accept or decline.'; end if;
  select * into intro from bubble_private.introductions where id = p_introduction and uid in (user_a, user_b) for update;
  if not found or intro.status <> 'pending' or intro.expires_at <= now()
    then raise exception 'That introduction is no longer available.'; end if;
  other := case when intro.user_a = uid then intro.user_b else intro.user_a end;
  if bubble_private.is_blocked(uid, other) then raise exception 'That introduction is no longer available.'; end if;
  mine := case when intro.user_a = uid then intro.a_response else intro.b_response end;
  theirs := case when intro.user_a = uid then intro.b_response else intro.a_response end;
  if mine is not null then return jsonb_build_object('id', intro.id, 'status', intro.status, 'connected', false); end if;

  if not p_accept then
    update bubble_private.introductions
      set a_response = case when user_a = uid then 'declined' else a_response end,
          b_response = case when user_b = uid then 'declined' else b_response end,
          status = 'declined', decided_at = now()
      where id = intro.id;
  elsif theirs = 'accepted' then
    update bubble_private.introductions
      set a_response = 'accepted', b_response = 'accepted', status = 'connected', decided_at = now()
      where id = intro.id;
    insert into bubble_private.connections (user_a, user_b, introduced_by) values (intro.user_a, intro.user_b, intro.introducer_id)
      on conflict do nothing;
  else
    update bubble_private.introductions
      set a_response = case when user_a = uid then 'accepted' else a_response end,
          b_response = case when user_b = uid then 'accepted' else b_response end
      where id = intro.id;
  end if;

  perform bubble_private.signal_user(uid, 'introductions');
  perform bubble_private.signal_user(other, 'introductions');
  if p_accept and theirs = 'accepted' then
    perform bubble_private.signal_user(uid, 'dm');
    perform bubble_private.signal_user(other, 'dm');
    perform bubble_private.signal_user(intro.introducer_id, 'introductions');
  end if;
  return jsonb_build_object('id', intro.id,
    'status', case when not p_accept then 'declined' when theirs = 'accepted' then 'connected' else 'pending' end,
    'connected', coalesce(p_accept and theirs = 'accepted', false));
end $$;

-- Removes a connection that came from an introduction. If you still share a bubble you stay connected that way.
create function public.remove_connection(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); removed integer;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or p_user = uid then raise exception 'Choose someone else.'; end if;
  delete from bubble_private.connections where user_a = least(uid, p_user) and user_b = greatest(uid, p_user);
  get diagnostics removed = row_count;
  if removed = 0 then raise exception 'Connection not found.'; end if;
  perform bubble_private.signal_user(uid, 'dm');
  perform bubble_private.signal_user(p_user, 'dm');
  return jsonb_build_object('userId', p_user, 'stillConnected', bubble_private.share_bubble(uid, p_user));
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.list_introduction_candidates(uuid, integer), public.introduce(uuid, uuid), public.list_introductions(),
  public.respond_to_introduction(uuid, boolean), public.remove_connection(uuid)
  from public, anon, authenticated;
grant execute on function
  public.list_introduction_candidates(uuid, integer), public.introduce(uuid, uuid), public.list_introductions(),
  public.respond_to_introduction(uuid, boolean), public.remove_connection(uuid)
  to authenticated;
commit;
