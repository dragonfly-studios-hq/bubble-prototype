-- Catch up: what other members posted or planned in your bubbles, newest first, with no cap.
--
-- It is read straight from posts and events, so it follows current access with no cleanup: leave a bubble, or
-- have it closed, and its items disappear; a deleted post or cancelled event drops out. It starts at the moment
-- you joined each bubble, never shows your own activity or anything from someone blocked either way, and counts a
-- repeating get-together once (its first occurrence). Replies, reactions, messages and reminders are personal
-- notifications and stay in that list.
--
-- 'seen_at' is the moment you last opened Catch up; anything newer is unread.
create table bubble_private.catch_up_seen (
  user_id uuid primary key references bubble_private.profiles(user_id) on delete cascade,
  seen_at timestamptz not null
);
alter table bubble_private.catch_up_seen enable row level security;
revoke all on bubble_private.catch_up_seen from public, anon, authenticated;

-- Everything that could appear for one person, unsorted. 'at' is when it was posted or planned.
create function bubble_private.catch_up_items(p_user uuid)
returns table (kind text, id uuid, at timestamptz, bubble_id uuid, bubble_name text, actor_id uuid, actor_name text,
  post_kind text, title text, activity_type text)
language sql stable security definer set search_path = '' as $$
  select 'post', p.id, p.created_at, p.bubble_id, b.name, p.author_id, pr.display_name, p.kind, a.title, a.activity_type
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.posts p on p.bubble_id = m.bubble_id and p.created_at >= m.joined_at
    join bubble_private.profiles pr on pr.user_id = p.author_id
    left join bubble_private.activities a on a.post_id = p.id
    where m.user_id = p_user and m.status = 'active' and p.author_id <> p_user
      and not bubble_private.is_blocked(p_user, p.author_id)
  union all
  select 'event', e.id, e.created_at, e.bubble_id, b.name, e.organizer_id, pr.display_name, e.status, e.title, null
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.event_occurrences e on e.bubble_id = m.bubble_id and e.created_at >= m.joined_at
    join bubble_private.profiles pr on pr.user_id = e.organizer_id
    where m.user_id = p_user and m.status = 'active' and e.organizer_id <> p_user
      and e.status <> 'cancelled' and (e.series_id is null or e.number = 1)
      and not bubble_private.is_blocked(p_user, e.organizer_id);
$$;

-- Newest first. The cursor is the 'at' and id of the last item received; 'unread' counts every unseen item, not just this page.
create function public.list_catch_up(p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  seen timestamptz; rows jsonb; more boolean; unread integer;
begin
  perform bubble_private.verified_email();
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Choose a complete cursor.'; end if;
  select s.seen_at into seen from bubble_private.catch_up_seen s where s.user_id = uid;

  select count(*)::integer into unread from bubble_private.catch_up_items(uid) i where seen is null or i.at > seen;

  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', x.kind, 'id', x.id, 'at', x.at, 'bubble', jsonb_build_object('id', x.bubble_id, 'name', x.bubble_name),
      'actor', jsonb_build_object('userId', x.actor_id, 'displayName', x.actor_name),
      'postKind', case when x.kind = 'post' then x.post_kind end,
      'title', x.title, 'activityType', x.activity_type,
      'unread', seen is null or x.at > seen) order by x.at desc, x.id desc), '[]'::jsonb) into rows
    from (select * from bubble_private.catch_up_items(uid) i
      where p_before_at is null or (i.at, i.id) < (p_before_at, p_before_id)
      order by i.at desc, i.id desc limit lim + 1) x;

  more := jsonb_array_length(rows) > lim;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(r order by o), '[]'::jsonb) from jsonb_array_elements(rows) with ordinality t(r, o) where o <= lim),
    'nextCursor', case when more then jsonb_build_object('at', rows -> (lim - 1) -> 'at', 'id', rows -> (lim - 1) -> 'id') end,
    'unread', unread);
end $$;

-- Marks everything up to now as seen.
create function public.mark_catch_up_seen() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.require_profile();
  insert into bubble_private.catch_up_seen (user_id, seen_at) values (uid, clock_timestamp())
    on conflict (user_id) do update set seen_at = excluded.seen_at;
end $$;

revoke all on function public.list_catch_up(timestamptz, uuid, integer), public.mark_catch_up_seen() from public, anon;
grant execute on function public.list_catch_up(timestamptz, uuid, integer), public.mark_catch_up_seen() to authenticated;
revoke all on function bubble_private.catch_up_items(uuid) from public, anon, authenticated;
