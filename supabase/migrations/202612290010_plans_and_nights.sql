begin;

-- Two lines of work changed the same functions: the plan page (202612220020 to 202612270003) and everything from the
-- group chat on (202612250020 to 202612280050). This puts both halves into each of them, whichever ran last.

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat', 'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album',
    'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge'));

-- A plan has places to vote on, a cover and a reminder, and a night has a host, a door and what the house needs.
create or replace function bubble_private.event_json(p_event uuid, p_viewer uuid, p_detail boolean default true) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'bubbleId', o.bubble_id, 'title', o.title, 'status', o.status,
    'startsAt', o.starts_at, 'timeZone', o.time_zone, 'localDate', o.local_date, 'localTime', to_char(o.local_time, 'HH24:MI'),
    'durationMinutes', o.duration_minutes, 'locationKind', o.location_kind, 'place', o.place, 'placeOpen', o.place_open,
    'placeLat', o.place_lat, 'placeLng', o.place_lng,
    'organizerId', o.organizer_id, 'organizerName', pr.display_name, 'postId', o.post_id,
    'cover', (select jsonb_build_object('id', md.id, 'path', md.object_key, 'contentType', md.content_type,
        'byteSize', md.byte_size, 'durationMs', md.duration_ms, 'width', md.width, 'height', md.height)
      from bubble_private.media_objects md where md.id = o.cover_media_id),
    'series', case when o.series_id is not null then
      jsonb_build_object('id', o.series_id, 'frequency', s.frequency, 'number', o.number, 'count', s.occurrence_count) end,
    'phase', bubble_private.event_phase(o.id), 'hosting', bubble_private.is_host(o.id, p_viewer),
    'myResponse', (select r.response from bubble_private.rsvps r where r.occurrence_id = o.id and r.user_id = p_viewer),
    'counts', (select jsonb_build_object('yes', count(*) filter (where r.response = 'yes'),
        'maybe', count(*) filter (where r.response = 'maybe'), 'no', count(*) filter (where r.response = 'no'))
      from bubble_private.rsvps r join bubble_private.members m
        on m.bubble_id = o.bubble_id and m.user_id = r.user_id and m.status = 'active'
      where r.occurrence_id = o.id))
  || case when not p_detail then '{}'::jsonb else jsonb_build_object(
    'note', o.note, 'link', o.link, 'version', o.version, 'createdAt', o.created_at, 'editedAt', o.edited_at,
    'reminderMinutes', o.reminder_minutes,
    'house', bubble_private.hosting_json(o.id, p_viewer),
    'responses', (select coalesce(jsonb_agg(jsonb_build_object('userId', r.user_id, 'name', rp.display_name,
        'response', r.response) order by rp.display_name, r.user_id), '[]'::jsonb)
      from bubble_private.rsvps r join bubble_private.profiles rp on rp.user_id = r.user_id
      join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = r.user_id and m.status = 'active'
      where r.occurrence_id = o.id),
    'polls', (select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'kind', pl.kind, 'closed', pl.closed_at is not null,
        'closesAt', pl.closes_at,
        'options', (select coalesce(jsonb_agg(jsonb_build_object('id', po.id, 'label', po.label, 'startsAt', po.starts_at,
            'localDate', (po.starts_at at time zone o.time_zone)::date,
            'durationMinutes', po.duration_minutes, 'latitude', po.latitude, 'longitude', po.longitude,
            'chosen', po.chosen,
            'votes', (select count(*) from bubble_private.votes v join bubble_private.members m
                on m.bubble_id = o.bubble_id and m.user_id = v.user_id and m.status = 'active' where v.option_id = po.id),
            'mine', exists (select from bubble_private.votes v where v.option_id = po.id and v.user_id = p_viewer),
            'voters', (select coalesce(jsonb_agg(jsonb_build_object('userId', v.user_id, 'name', vp.display_name)
                order by vp.display_name, v.user_id), '[]'::jsonb)
              from bubble_private.votes v join bubble_private.profiles vp on vp.user_id = v.user_id
              join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = v.user_id and m.status = 'active'
              where v.option_id = po.id)) order by po.position), '[]'::jsonb)
          from bubble_private.poll_options po where po.poll_id = pl.id)) order by pl.kind), '[]'::jsonb)
      from bubble_private.polls pl where pl.occurrence_id = o.id),
    'attachments', (select coalesce(jsonb_agg(jsonb_build_object('id', md.id, 'path', md.object_key,
        'contentType', md.content_type, 'byteSize', md.byte_size, 'durationMs', md.duration_ms,
        'width', md.width, 'height', md.height, 'ownerId', md.owner_id) order by t.position), '[]'::jsonb)
      from bubble_private.attachments t join bubble_private.media_objects md on md.id = t.media_id
      where t.occurrence_id = o.id)) end
  from bubble_private.event_occurrences o
  join bubble_private.profiles pr on pr.user_id = o.organizer_id
  left join bubble_private.event_series s on s.id = o.series_id
  where o.id = p_event;
$$;

CREATE OR REPLACE FUNCTION bubble_private.notification_visible(n bubble_private.notifications)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    when 'event_updated' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e where e.id = n.event_id and e.status <> 'cancelled')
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
    when 'cohost' then bubble_private.is_host(n.event_id, n.user_id) and bubble_private.event_phase(n.event_id) <> 'over'
    when 'host_said' then bubble_private.event_phase(n.event_id) <> 'over'
      and bubble_private.is_active_member((select e.bubble_id from bubble_private.event_occurrences e where e.id = n.event_id), n.user_id)
    when 'door_open' then bubble_private.event_phase(n.event_id) = 'open'
      and bubble_private.is_active_member((select e.bubble_id from bubble_private.event_occurrences e where e.id = n.event_id), n.user_id)
    when 'arrived' then bubble_private.is_host(n.event_id, n.user_id) and exists (select from bubble_private.event_arrivals a
      where a.occurrence_id = n.event_id and a.user_id = n.actor_id)
    when 'thanks' then bubble_private.is_host(n.event_id, n.user_id) and exists (select from bubble_private.event_thanks t
      where t.occurrence_id = n.event_id and t.user_id = n.actor_id)
    when 'introduction' then exists (select from bubble_private.introductions i
      where i.introducer_id = n.actor_id and i.status = 'pending' and i.expires_at > now()
        and (i.user_a = n.user_id and i.a_response is null or i.user_b = n.user_id and i.b_response is null))
    when 'connected' then bubble_private.connected(n.user_id, n.actor_id)
    when 'matched' then true
    when 'sunday' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'lore' then exists (select from bubble_private.lore l where l.id::text = n.detail and bubble_private.can_see_lore(l, n.user_id))
    when 'bet_said' then exists (select from bubble_private.chat_messages c join bubble_private.bets t on t.message_id = c.id
      where c.id::text = n.detail and t.said is not null and t.result is null and bubble_private.can_read_chat(c, n.user_id))
      and exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
    when 'bet_settled' then exists (select from bubble_private.chat_messages c where c.id::text = n.detail and bubble_private.can_read_chat(c, n.user_id))
      and exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
    -- Only while it is still tonight and they are still down themselves.
    when 'down' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and jsonb_array_length(bubble_private.down_json(n.bubble_id, n.user_id) -> 'people') > 0
    when 'merge_ask' then exists (select from bubble_private.merge_asks a
      where 'merge_ask:' || a.id = n.dedupe_key and bubble_private.ask_waiting(a))
    when 'merge_yes' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'merge_on' then bubble_private.is_active_member(n.bubble_id, n.user_id) and exists (select from bubble_private.merges g
      join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
      where 'merge_on:' || g.bubble_id = n.dedupe_key and g.pops_at > now())
    when 'merge_popped' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'popped')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    -- Only while you haven't added anything.
    when 'album' then exists (select from bubble_private.event_occurrences e join bubble_private.bubbles b on b.id = e.bubble_id and b.status = 'active'
        where e.id = n.event_id and e.status = 'confirmed')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and not bubble_private.has_added(n.event_id, n.user_id)
    when 'thread' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and exists (select from bubble_private.chat_messages c where c.id::text = n.detail and bubble_private.can_read_chat(c, n.user_id))
    when 'suggested' then bubble_private.is_admin(n.bubble_id, n.user_id) and exists (select from bubble_private.referrals r
      where 'suggested:' || r.id = n.dedupe_key and r.status = 'pending')
    when 'suggestion_yes' then bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.referrals r where 'suggestion_yes:' || r.id = n.dedupe_key and not bubble_private.friend_joined(r.id))
    when 'birthday' then bubble_private.share_bubble(n.user_id, n.actor_id) and exists (select from bubble_private.birthdays d where d.user_id = n.actor_id)
    when 'nudge' then exists (select from bubble_private.nudges g where 'nudge:' || g.id = n.dedupe_key)
    else false
  end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_push_jobs(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        when 'cohost' then 'You’ve been handed the keys.'
        when 'host_said' then 'Your host has something to say.'
        when 'door_open' then 'The door’s open.'
        when 'arrived' then 'Someone’s at the door.'
        when 'thanks' then 'Someone thanked you for hosting.'
        when 'introduction' then 'A friend wants you to meet someone.'
        when 'connected' then 'You both said yes. Say hello.'
        when 'matched' then 'Two people you introduced both said yes.'
        when 'sunday' then 'Sunday’s results are in.'
        when 'lore' then 'Something you said is Lore now.'
        when 'bet_said' then 'Someone says a bet is settled. Agree?'
        when 'bet_settled' then 'A bet has been settled.'
        when 'down' then 'You’re not the only one down tonight.'
        when 'merge_ask' then 'A friend wants to merge bubbles for a night.'
        when 'merge_yes' then 'They said yes. Your merge is on.'
        when 'merge_on' then 'Your bubble is merging with another for a night. You in?'
        when 'merge_popped' then 'Your merge popped. Keep the photos and the people.'
        when 'album' then 'Got photos from last night? Drop them in the album.'
        when 'event_created' then 'A new plan was made.'
        when 'event_updated' then case n.detail when 'poll' then 'Voting is open again on a plan.' else 'A plan was updated.' end
        when 'thread' then 'Someone replied in a thread you’re in.'
        when 'suggested' then 'Someone wants to bring a friend in.'
        when 'suggestion_yes' then 'Your friend can come in. Send them the link.'
        when 'birthday' then 'It’s a friend’s birthday tomorrow.'
        when 'nudge' then 'You asked me to remind you.'
        else case n.detail when '1h' then 'A plan starts within the hour.' when '24h' then 'A plan is coming up tomorrow.' else 'A plan is coming up soon.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind in ('chat', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_yes', 'merge_popped', 'thread', 'suggested', 'suggestion_yes') then n.bubble_id end,
        'messageId', case when n.kind = 'thread' then n.detail end,
        'eventId', case when n.kind in ('cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'album') then n.event_id end)));
  end loop;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.list_bubble_activity()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        where p.bubble_id = mine.bubble_id and p.kind <> 'plan' and not bubble_private.is_blocked(uid, p.author_id)
        union all
        select 'event', e.id, e.created_at, e.organizer_id, null, left(e.title, 140)
        from bubble_private.event_occurrences e
        where e.bubble_id = mine.bubble_id and e.status <> 'cancelled' and (e.series_id is null or e.number = 1)
          and not bubble_private.is_blocked(uid, e.organizer_id)) x
      order by x.at desc, x.id desc limit 1) l on true
    left join bubble_private.profiles pr on pr.user_id = l.actor_id), '[]'::jsonb);
end $function$;

-- A cover can be read like any other picture, also after a merge has popped.
create or replace function bubble_media.can_read(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m
    left join bubble_private.attachments a on a.media_id = m.id
    left join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.state = 'ready' and (
      (m.bubble_id is not null and b.status in ('active', 'popped') and bubble_private.is_active_member(m.bubble_id, auth.uid())
        and (a.media_id is not null
          or exists (select from bubble_private.event_occurrences e where e.cover_media_id = m.id)
          or (m.suggestion and m.owner_id = auth.uid())))
      or (a.message_id is not null and exists (select from bubble_private.messages x
          join bubble_private.dm_threads t on t.id = x.thread_id
          where x.id = a.message_id and auth.uid() in (t.user_a, t.user_b)))));
$$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
commit;
