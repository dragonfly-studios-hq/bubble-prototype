begin;
-- New photos in an album are news for your notifications, not for the page: one line per person, album and day,
-- counting up as they add more. It never sends an alert to anyone's phone.
alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'mention', 'chat', 'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album', 'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge', 'game', 'photos'));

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
    when 'mention' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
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
    -- Only while any of them are still there.
    when 'photos' then exists (select from bubble_private.event_occurrences e join bubble_private.bubbles b on b.id = e.bubble_id and b.status = 'active'
        where e.id = n.event_id and e.status = 'confirmed')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and bubble_private.has_added(n.event_id, n.actor_id)
      and not bubble_private.is_blocked(n.user_id, n.actor_id)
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

create function bubble_private.photos_added() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); batch record; person uuid;
begin
  -- Only what somebody adds themselves. Photos carried over from a merge are nobody's news.
  for batch in select o.id, o.bubble_id, count(*)::integer as files from changed c
      join bubble_private.event_occurrences o on o.id = c.occurrence_id
      join bubble_private.media_objects m on m.id = c.media_id and m.owner_id = uid
      group by o.id, o.bubble_id loop
    for person in select m.user_id from bubble_private.members m where m.bubble_id = batch.bubble_id and m.status = 'active'
        and m.user_id <> uid and not bubble_private.is_blocked(uid, m.user_id) loop
      insert into bubble_private.notifications as n (user_id, kind, bubble_id, actor_id, event_id, detail, dedupe_key)
        values (person, 'photos', batch.bubble_id, uid, batch.id, batch.files::text, 'photos:' || batch.id || ':' || uid || ':' || current_date)
        on conflict (user_id, dedupe_key) do update set created_at = clock_timestamp(), read_at = null,
          detail = (n.detail::integer + excluded.detail::integer)::text;
      perform bubble_private.signal_user(person, 'notifications');
    end loop;
  end loop;
  return null;
end $$;
create trigger photos_added after insert on bubble_private.attachments
  referencing new table as changed for each statement execute function bubble_private.photos_added();

-- The card under your bubbles has two sides: the latest from all of them, newest first, and photos from a while ago.
drop function public.get_front_card();
create function public.get_front_cards() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  return jsonb_build_object(
    'latest', (select coalesce(jsonb_agg(jsonb_build_object('bubbleId', p.bubble_id,
        'name', (select display_name from bubble_private.profiles where user_id = p.author_id),
        'post', bubble_private.front_post_json(p, uid), 'photo', bubble_private.photos_json(p.id) ->> 0,
        'score', (select round(avg(r.score), 1) from bubble_private.thing_scores r where r.thing_id = p.thing_id and not bubble_private.is_blocked(uid, r.user_id)))
        order by p.created_at desc, p.id), '[]'::jsonb)
      from (select x.* from bubble_private.posts x join bubble_private.members m on m.bubble_id = x.bubble_id and m.user_id = uid and m.status = 'active'
          join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
        where x.created_at > now() - interval '14 days' and bubble_private.on_front(x, uid) order by x.created_at desc, x.id limit 8) p),
    -- A different few each day.
    'memories', (select coalesce(jsonb_agg(jsonb_build_object('bubbleId', e.bubble_id, 'albumId', e.id, 'title', e.title, 'at', e.starts_at,
        'photo', (select (f.media).object_key from bubble_private.album_files(e.id, uid) f where (f.media).content_type <> 'video/mp4' order by f.picks desc, f.position limit 1),
        'people', (select jsonb_agg(distinct jsonb_build_object('id', w.user_id, 'name', w.display_name)) from bubble_private.album_files(e.id, uid) f join bubble_private.profiles w on w.user_id = (f.media).owner_id))
        order by md5(e.id::text || current_date::text)), '[]'::jsonb)
      from (select o.* from bubble_private.event_occurrences o join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
          join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
        where o.starts_at < now() - interval '7 days'
          and exists (select from bubble_private.album_files(o.id, uid) f where (f.media).content_type <> 'video/mp4')
        order by md5(o.id::text || current_date::text) limit 6) e));
end $$;

revoke all on function bubble_private.photos_added() from public, anon, authenticated;
revoke all on function public.get_front_cards() from public, anon, authenticated;
grant execute on function public.get_front_cards() to authenticated;
commit;
