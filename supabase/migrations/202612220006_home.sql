begin;

-- Home: personal pins, thread activity and one bounded read that gathers everything a member should see first.

-- A member's pinned bubbles, in the order they chose. Rows for bubbles they later leave are ignored and swept
-- the next time they change their pins.
create table bubble_private.pins (
  user_id uuid not null references bubble_private.profiles on delete cascade,
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  position smallint not null check (position between 0 and 5),
  primary key (user_id, bubble_id),
  unique (user_id, position) deferrable initially deferred
);
alter table bubble_private.pins enable row level security;
revoke all on bubble_private.pins from public, anon, authenticated;

-- A thread is as recent as its newest reply, so Home can order threads without scanning every reply.
alter table bubble_private.posts add column activity_at timestamptz;
update bubble_private.posts p set activity_at = greatest(p.created_at,
  coalesce((select max(r.created_at) from bubble_private.replies r where r.post_id = p.id), p.created_at));
alter table bubble_private.posts alter column activity_at set not null;
alter table bubble_private.posts alter column activity_at set default clock_timestamp();
create index on bubble_private.posts (bubble_id, activity_at desc, id desc);

create function bubble_private.touch_thread() returns trigger
language plpgsql set search_path = '' as $$
begin
  update bubble_private.posts set activity_at = new.created_at where id = new.post_id and activity_at < new.created_at;
  return new;
end $$;
create trigger replies_touch_thread after insert on bubble_private.replies
  for each row execute function bubble_private.touch_thread();

-- Pins ---------------------------------------------------------------------------------------------

create function bubble_private.sweep_pins() returns void
language sql set search_path = '' as $$
  delete from bubble_private.pins p where p.user_id = auth.uid()
    and not exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.bubble_id = p.bubble_id and m.user_id = p.user_id and m.status = 'active' and b.status = 'active');
  update bubble_private.pins p set position = r.n
    from (select bubble_id, (row_number() over (order by position) - 1)::smallint n
      from bubble_private.pins where user_id = auth.uid()) r
    where p.user_id = auth.uid() and p.bubble_id = r.bubble_id;
$$;

create function bubble_private.pins_json(p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by p.position), '[]'::jsonb)
  from bubble_private.pins p
  join bubble_private.bubbles b on b.id = p.bubble_id and b.status = 'active'
  where p.user_id = p_viewer and bubble_private.is_active_member(b.id, p_viewer);
$$;

-- Pins or unpins one bubble. A new pin goes to the end. Returns the pins in order.
create function public.set_pin(p_bubble uuid, p_pinned boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if p_pinned is null then raise exception 'Choose pin or unpin.'; end if;
  perform bubble_private.sweep_pins();
  if p_pinned then
    if not exists (select from bubble_private.pins where user_id = auth.uid() and bubble_id = p_bubble) then
      if (select count(*) from bubble_private.pins where user_id = auth.uid()) >= 6
        then raise exception 'You can pin up to 6 bubbles. Unpin one first.'; end if;
      insert into bubble_private.pins (user_id, bubble_id, position)
        select auth.uid(), p_bubble, count(*) from bubble_private.pins where user_id = auth.uid();
    end if;
  else
    delete from bubble_private.pins where user_id = auth.uid() and bubble_id = p_bubble;
    perform bubble_private.sweep_pins();
  end if;
  return bubble_private.pins_json(auth.uid());
end $$;

-- Saves a new order. The list must name exactly the bubbles that are pinned now, so a stale screen cannot
-- silently drop or resurrect a pin.
create function public.reorder_pins(p_bubbles uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.sweep_pins();
  if p_bubbles is null or cardinality(p_bubbles) <> (select count(distinct x) from unnest(p_bubbles) x)
    or exists (select unnest(p_bubbles) except select bubble_id from bubble_private.pins where user_id = auth.uid())
    or exists (select bubble_id from bubble_private.pins where user_id = auth.uid() except select unnest(p_bubbles))
  then raise exception 'Your pins changed. Refresh and try again.'; end if;
  update bubble_private.pins p set position = (o.n - 1)::smallint
    from unnest(p_bubbles) with ordinality o(id, n) where p.user_id = auth.uid() and p.bubble_id = o.id;
  return bubble_private.pins_json(auth.uid());
end $$;

-- Home ---------------------------------------------------------------------------------------------

-- Each section holds at most p_limit items (1–10). 'actions' are things only this member can do, soonest
-- deadline first, then oldest first; 'actionCount' says how many there are in all. 'recent' lists bubble threads by
-- their latest activity, and 'events' the next confirmed gatherings. Every part follows current membership.
create function public.get_home(p_limit integer default 5) returns jsonb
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
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('source', 'bubble', 'bubbleId', t.bubble_id, 'bubbleName', t.name,
        'activityAt', t.activity_at, 'post', bubble_private.post_json(t.id, uid)) order by t.activity_at desc, t.id desc)
      from (select x.* from (select b.id bubble_id, b.name from bubble_private.members m
          join bubble_private.bubbles b on b.id = m.bubble_id
          where m.user_id = uid and m.status = 'active' and b.status = 'active') mine
        cross join lateral (select p.id, p.activity_at, mine.bubble_id, mine.name from bubble_private.posts p
          where p.bubble_id = mine.bubble_id order by p.activity_at desc, p.id desc limit lim) x
        order by x.activity_at desc, x.id desc limit lim) t), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(bubble_private.event_json(e.id, uid, false) order by e.starts_at, e.id)
      from (select o.id, o.starts_at from bubble_private.event_occurrences o
        join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
        join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
        where o.status = 'confirmed' and o.starts_at + make_interval(mins => coalesce(o.duration_minutes, 0)) >= now()
        order by o.starts_at, o.id limit lim) e), '[]'::jsonb));
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.set_pin(uuid, boolean), public.reorder_pins(uuid[]), public.get_home(integer)
  from public, anon, authenticated;
grant execute on function public.set_pin(uuid, boolean), public.reorder_pins(uuid[]), public.get_home(integer)
  to authenticated;
commit;
