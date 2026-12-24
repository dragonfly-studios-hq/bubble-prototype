begin;

-- Catch up becomes a feed: what others posted, planned or sent you across every bubble and conversation, with the
-- content itself (text, pictures, activity, plans) so it can be read, reacted to and answered in place.
--
-- * Your own posts and plans are included.
-- * A post shared into several bubbles at once is stored once per bubble, tied together by a shared crosspost_id. The
--   feed merges those into one card that lists only the copies you can see; reactions and replies go to whichever
--   copy you pick, because each bubble has its own conversation.
-- * A private conversation appears once, as the latest message the other person sent you. Messages can now be
--   reacted to as well; answering one is just sending a message.
-- * Whether something is "new" is no longer tracked here. Each bubble keeps its own unread count, and the feed is
--   simply everything, newest first, ending in "You're all caught up".
--
-- Like before, the feed is read straight from the source tables, so it follows current access with no cleanup: leave
-- a bubble or have it closed and its items go; blocked people vanish either way; deleted posts drop out.

alter table bubble_private.posts add column crosspost_id uuid;
create index on bubble_private.posts (crosspost_id, author_id) where crosspost_id is not null;

-- Reactions on private messages ------------------------------------------------------------------------------
alter table bubble_private.reactions add column message_id uuid references bubble_private.messages on delete cascade;
alter table bubble_private.reactions drop constraint reactions_check;
alter table bubble_private.reactions add constraint reactions_check check (num_nonnulls(post_id, reply_id, message_id) = 1);
create unique index on bubble_private.reactions (message_id, user_id, reaction) where message_id is not null;

create function bubble_private.message_reactions_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('reaction', t.reaction, 'count', t.n, 'mine', t.mine) order by t.reaction), '[]'::jsonb)
  from (select r.reaction, count(*)::integer as n, bool_or(r.user_id = p_viewer) as mine
        from bubble_private.reactions r where r.message_id = p_message group by r.reaction) t;
$$;

-- Only the two people in a conversation can react to its messages, and not once either has blocked the other.
create function bubble_private.require_message_access(p_message uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from bubble_private.messages m join bubble_private.dm_threads t on t.id = m.thread_id
      where m.id = p_message and auth.uid() in (t.user_a, t.user_b)
        and not bubble_private.is_blocked(t.user_a, t.user_b)) then
    raise exception 'Message not found.';
  end if;
end $$;

drop function public.set_reaction(uuid, uuid, text, boolean);
-- Sets one reaction on a post, a reply or a private message, and is safe to repeat. Returns the target's updated reactions.
create function public.set_reaction(p_post uuid, p_reply uuid, p_reaction text, p_on boolean, p_message uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare target_post uuid := p_post;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if num_nonnulls(p_post, p_reply, p_message) <> 1 then raise exception 'Choose a post, a reply or a message.'; end if;
  if p_reaction not in ('like', 'love', 'laugh', 'wow', 'sad', 'celebrate') then raise exception 'Choose a reaction.'; end if;
  if p_message is not null then
    perform bubble_private.require_message_access(p_message);
    if p_on then
      insert into bubble_private.reactions (message_id, user_id, reaction) values (p_message, auth.uid(), p_reaction)
        on conflict (message_id, user_id, reaction) where message_id is not null do nothing;
    else
      delete from bubble_private.reactions where user_id = auth.uid() and reaction = p_reaction and message_id = p_message;
    end if;
    return bubble_private.message_reactions_json(p_message, auth.uid());
  end if;
  if p_reply is not null then
    select post_id into target_post from bubble_private.replies where id = p_reply;
    if target_post is null then raise exception 'Reply not found.'; end if;
  end if;
  perform bubble_private.post_bubble(target_post);
  if p_on then
    if p_post is not null then
      insert into bubble_private.reactions (post_id, user_id, reaction) values (p_post, auth.uid(), p_reaction)
        on conflict (post_id, user_id, reaction) where post_id is not null do nothing;
    else
      insert into bubble_private.reactions (reply_id, user_id, reaction) values (p_reply, auth.uid(), p_reaction)
        on conflict (reply_id, user_id, reaction) where reply_id is not null do nothing;
    end if;
  else
    delete from bubble_private.reactions
      where user_id = auth.uid() and reaction = p_reaction and post_id is not distinct from p_post and reply_id is not distinct from p_reply;
  end if;
  return bubble_private.reactions_json(p_post, p_reply, auth.uid());
end $$;

-- Message reactions are private to the conversation and never raise a notification.
create or replace function bubble_private.reaction_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid; bid uuid; author uuid;
begin
  if new.message_id is not null then return null; end if;
  if new.reply_id is not null then
    select r.post_id, r.author_id into pid, author from bubble_private.replies r where r.id = new.reply_id;
  else
    pid := new.post_id;
    select p.author_id into author from bubble_private.posts p where p.id = pid;
  end if;
  select p.bubble_id into bid from bubble_private.posts p where p.id = pid;
  if author is null or author = new.user_id or bubble_private.is_blocked(author, new.user_id)
      or not bubble_private.is_active_member(bid, author) then
    return null;
  end if;
  perform bubble_private.notify(author, 'reaction', 'reaction:' || coalesce(new.reply_id, new.post_id) || ':' || new.user_id,
    null, false, bid, new.user_id, pid, new.reply_id, null, null, null);
  return null;
end $$;

-- The feed ------------------------------------------------------------------------------------------------------
drop function public.list_catch_up(timestamptz, uuid, integer);
drop function public.mark_catch_up_seen();
-- bubble_private.catch_up_items(uuid) stays: the per-bubble unread counts are built on it.
drop table bubble_private.catch_up_seen;

-- Every post a person can see: they are an active member of its active bubble, it was made after they joined, and
-- neither of them has blocked the other.
create function bubble_private.catch_up_posts(p_user uuid)
returns table (id uuid, bubble_id uuid, author_id uuid, crosspost_id uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.bubble_id, p.author_id, p.crosspost_id, p.created_at
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.posts p on p.bubble_id = m.bubble_id and p.created_at >= m.joined_at
    where m.user_id = p_user and m.status = 'active' and not bubble_private.is_blocked(p_user, p.author_id);
$$;

-- One row per card, unsorted. 'at' is when it was posted, planned or sent. Copies of one shared post collapse into
-- the newest copy.
create function bubble_private.feed_items(p_user uuid)
returns table (kind text, id uuid, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'post', x.id, x.created_at
    from (select v.id, v.created_at, row_number() over (
            partition by v.author_id, coalesce(v.crosspost_id, v.id) order by v.created_at desc, v.id desc) rn
          from bubble_private.catch_up_posts(p_user) v) x
    where x.rn = 1
  union all
  select 'event', e.id, e.created_at
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.event_occurrences e on e.bubble_id = m.bubble_id and e.created_at >= m.joined_at
    where m.user_id = p_user and m.status = 'active'
      and e.status <> 'cancelled' and (e.series_id is null or e.number = 1)
      and not bubble_private.is_blocked(p_user, e.organizer_id)
  union all
  select 'dm', x.id, x.created_at
    from (select distinct on (t.id) m.id, m.created_at
          from bubble_private.dm_threads t
          join bubble_private.messages m on m.thread_id = t.id and m.sender_id <> p_user
          where p_user in (t.user_a, t.user_b) and not bubble_private.is_blocked(t.user_a, t.user_b)
          order by t.id, m.seq desc) x;
$$;

-- What one card shows. Reactions and reply counts are the viewer's view of each copy.
create function bubble_private.feed_json(p_kind text, p_id uuid, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'post' then (
      select jsonb_build_object('kind', 'post', 'id', p.id, 'at', p.created_at, 'mine', p.author_id = p_viewer,
        'author', jsonb_build_object('userId', p.author_id, 'displayName', pr.display_name),
        'copies', (select jsonb_agg(jsonb_build_object('bubble', jsonb_build_object('id', c.bubble_id, 'name', b.name),
            'post', bubble_private.post_json(c.id, p_viewer)) order by (c.id = p.id) desc, b.name, c.id)
          from bubble_private.catch_up_posts(p_viewer) c join bubble_private.bubbles b on b.id = c.bubble_id
          where c.author_id = p.author_id and (c.id = p.id or (p.crosspost_id is not null and c.crosspost_id = p.crosspost_id))))
      from bubble_private.posts p join bubble_private.profiles pr on pr.user_id = p.author_id where p.id = p_id)
    when 'event' then (
      select jsonb_build_object('kind', 'event', 'id', o.id, 'at', o.created_at, 'mine', o.organizer_id = p_viewer,
        'author', jsonb_build_object('userId', o.organizer_id, 'displayName', pr.display_name),
        'bubble', jsonb_build_object('id', o.bubble_id, 'name', b.name),
        'note', o.note, 'event', bubble_private.event_json(o.id, p_viewer, false))
      from bubble_private.event_occurrences o join bubble_private.profiles pr on pr.user_id = o.organizer_id
        join bubble_private.bubbles b on b.id = o.bubble_id where o.id = p_id)
    else (
      select jsonb_build_object('kind', 'dm', 'id', m.id, 'at', m.created_at, 'mine', false,
        'author', jsonb_build_object('userId', m.sender_id, 'displayName', pr.display_name),
        'message', bubble_private.message_json(m.id, p_viewer)
          || jsonb_build_object('reactions', bubble_private.message_reactions_json(m.id, p_viewer)))
      from bubble_private.messages m join bubble_private.profiles pr on pr.user_id = m.sender_id where m.id = p_id)
  end;
$$;

-- Newest first. The cursor is the 'at' and id of the last card received; nextCursor is null on the last page.
create function public.list_catch_up(p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  kinds text[]; ids uuid[]; ats timestamptz[]; more boolean;
begin
  perform bubble_private.verified_email();
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Choose a complete cursor.'; end if;
  select coalesce(array_agg(x.kind order by x.at desc, x.id desc), '{}'), coalesce(array_agg(x.id order by x.at desc, x.id desc), '{}'),
      coalesce(array_agg(x.at order by x.at desc, x.id desc), '{}')
    into kinds, ids, ats
    from (select * from bubble_private.feed_items(uid) i
      where p_before_at is null or (i.at, i.id) < (p_before_at, p_before_id)
      order by i.at desc, i.id desc limit lim + 1) x;
  more := cardinality(ids) > lim;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(bubble_private.feed_json(u.kind, u.id, uid) order by u.n)
      from unnest(kinds, ids) with ordinality u(kind, id, n) where u.n <= lim), '[]'::jsonb),
    'nextCursor', case when more then jsonb_build_object('at', ats[lim], 'id', ids[lim]) end);
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.list_catch_up(timestamptz, uuid, integer), public.set_reaction(uuid, uuid, text, boolean, uuid)
  from public, anon;
grant execute on function public.list_catch_up(timestamptz, uuid, integer), public.set_reaction(uuid, uuid, text, boolean, uuid)
  to authenticated;
commit;
