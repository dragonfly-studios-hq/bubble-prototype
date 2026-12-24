-- "Needs you" no longer asks for RSVPs: Upcoming plans answers them in place, so the prompt only duplicated it.
-- Everything else in get_home is unchanged.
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
      and not exists (select from bubble_private.votes v where v.poll_id = p.id and v.user_id = uid)),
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
