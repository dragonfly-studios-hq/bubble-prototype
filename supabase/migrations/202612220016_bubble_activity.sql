-- What each of your bubbles has been up to: how much is new since you last opened it, and its latest activity.
--
-- 'New' means what other members posted or planned since you last opened the bubble, or since you joined if you
-- never have. It reuses the Catch up rules (never your own, never from someone blocked, a repeating get-together
-- counts once), so the two always agree. Opening a bubble marks it seen.
create table bubble_private.bubble_seen (
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  bubble_id uuid not null references bubble_private.bubbles(id) on delete cascade,
  seen_at timestamptz not null,
  primary key (user_id, bubble_id)
);
alter table bubble_private.bubble_seen enable row level security;
revoke all on bubble_private.bubble_seen from public, anon, authenticated;

-- One entry per active bubble, in no particular order. 'last' is the newest post or get-together by anyone you can
-- see (including you), or null for an empty bubble. 'text' is a short preview of the post, or the title of an
-- activity or get-together; it is never more than 140 characters.
create function public.list_bubble_activity() returns jsonb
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

-- Marks one bubble seen as of now. Opening a bubble calls this.
create function public.mark_bubble_seen(p_bubble uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.require_member(p_bubble);
  insert into bubble_private.bubble_seen (user_id, bubble_id, seen_at) values (auth.uid(), p_bubble, clock_timestamp())
    on conflict (user_id, bubble_id) do update set seen_at = excluded.seen_at;
end $$;

revoke all on function public.list_bubble_activity(), public.mark_bubble_seen(uuid) from public, anon;
grant execute on function public.list_bubble_activity(), public.mark_bubble_seen(uuid) to authenticated;
