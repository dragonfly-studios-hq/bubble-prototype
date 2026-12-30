-- One way to post. Whatever someone writes can also rate a thing, ask for something, or both.
-- Ratings are one to five bubbles. Asking puts a button on the post for people who can help.
begin;

alter table bubble_private.thing_scores drop constraint thing_scores_score_check;
update bubble_private.thing_scores set score = greatest(1, round(score / 2));
alter table bubble_private.thing_scores add constraint thing_scores_score_check check (score between 1 and 5 and score = trunc(score));

alter table bubble_private.posts add column asks boolean not null default false;
create table bubble_private.post_offers (
  post_id uuid not null references bubble_private.posts(id) on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (post_id, user_id)
);
create index on bubble_private.post_offers (user_id);
alter table bubble_private.post_offers enable row level security;

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'mention', 'chat', 'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album', 'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge', 'game', 'photos', 'offer'));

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
    -- Only while they still offer.
    when 'offer' then bubble_private.is_active_member(n.bubble_id, n.user_id) and not bubble_private.is_blocked(n.user_id, n.actor_id)
      and exists (select from bubble_private.post_offers f where f.post_id = n.post_id and f.user_id = n.actor_id)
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
        when 'mention' then 'Someone mentioned you in a post.'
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
        when 'offer' then 'Someone can help.'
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

CREATE OR REPLACE FUNCTION bubble_private.save_score(p_thing uuid, p_score numeric, p_words text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if p_score is null or p_score not between 1 and 5 or p_score <> trunc(p_score) then raise exception 'Choose 1 to 5 bubbles.'; end if;
  if length(btrim(coalesce(p_words, ''))) > 2000 then raise exception 'Use up to 2000 characters.'; end if;
  insert into bubble_private.thing_scores (thing_id, user_id, score, words)
    values (p_thing, auth.uid(), p_score, btrim(coalesce(p_words, '')))
    on conflict (thing_id, user_id) do update set score = excluded.score, words = excluded.words, created_at = clock_timestamp();
  delete from bubble_private.thing_wants where thing_id = p_thing and user_id = auth.uid();
end $function$;

CREATE OR REPLACE FUNCTION bubble_private.front_post_json(p bubble_private.posts, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', p.id, 'kind', case when o.id is not null then 'plan' when p.thing_id is not null then 'rec' else 'tea' end,
    'by', p.author_id, 'at', p.created_at, 'thingId', p.thing_id, 'asks', p.asks,
    'helpers', (select coalesce(jsonb_agg(f.user_id order by f.created_at), '[]'::jsonb) from bubble_private.post_offers f
      where f.post_id = p.id and bubble_private.is_active_member(p.bubble_id, f.user_id) and not bubble_private.is_blocked(p_viewer, f.user_id)),
    'title', coalesce(o.title, p.headline, nullif(left(p.body, 120), ''), 'Photos'),
    'body', case when o.id is not null then o.note when p.headline is null and length(p.body) <= 120 then '' else p.body end,
    'photos', bubble_private.photos_json(p.id),
    'canRemove', o.id is null and (p.author_id = p_viewer or bubble_private.is_admin(p.bubble_id, p_viewer)),
    'loves', (select coalesce(jsonb_agg(x.user_id order by x.created_at), '[]'::jsonb) from bubble_private.reactions x
      where x.post_id = p.id and x.reaction = 'love' and not bubble_private.is_blocked(p_viewer, x.user_id)),
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'by', r.author_id, 'text', r.body) order by r.created_at, r.id), '[]'::jsonb)
      from bubble_private.replies r where r.post_id = p.id and not bubble_private.is_blocked(p_viewer, r.author_id)),
    'plan', case when o.id is not null then jsonb_build_object('eventId', o.id, 'date', o.local_date, 'time', to_char(o.local_time, 'HH24:MI'),
      'place', coalesce(o.place, ''),
      'going', (select coalesce(jsonb_agg(v.user_id order by v.updated_at), '[]'::jsonb) from bubble_private.rsvps v
        where v.occurrence_id = o.id and v.response = 'yes' and bubble_private.is_active_member(o.bubble_id, v.user_id) and not bubble_private.is_blocked(p_viewer, v.user_id)),
      'unsure', (select coalesce(jsonb_agg(v.user_id order by v.updated_at), '[]'::jsonb) from bubble_private.rsvps v
        where v.occurrence_id = o.id and v.response = 'maybe' and bubble_private.is_active_member(o.bubble_id, v.user_id) and not bubble_private.is_blocked(p_viewer, v.user_id))) end)
  from (select 1) one left join bubble_private.event_occurrences o on o.post_id = p.id;
$function$;

-- What people wrote stays their post. The thing it rates is named beside it, and can be on no list yet: an empty name.
alter table bubble_private.things drop constraint things_list_name_check;
alter table bubble_private.things add constraint things_list_name_check check (length(list_name) <= 40 and list_name = btrim(list_name));

drop function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric);
create function public.post_to_front(p_bubble uuid, p_headline text, p_body text, p_request uuid, p_media uuid[] default '{}',
  p_list text default null, p_score numeric default null, p_ask boolean default false, p_thing text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; pid uuid; tid uuid; head text := btrim(coalesce(p_headline, ''));
  words text := btrim(coalesce(p_body, '')); list text := nullif(btrim(coalesce(p_list, '')), '');
  thing text := coalesce(nullif(btrim(coalesce(p_thing, '')), ''), case when list is not null then head end);
  media uuid[] := coalesce(p_media, '{}'); n integer := cardinality(coalesce(p_media, '{}'));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(head) not between 1 and 120 then raise exception 'Use 1–120 characters for the headline.'; end if;
  if length(words) > 2000 then raise exception 'Use up to 2000 characters.'; end if;
  if thing is null and p_score is not null then raise exception 'Say what you’re rating.'; end if;
  if length(list) > 40 then raise exception 'Use up to 40 characters for the list.'; end if;
  if length(thing) > 80 then raise exception 'Use up to 80 characters for its name.'; end if;
  if n > 10 then raise exception 'Use up to 10 photos in a post.'; end if;
  if (select count(distinct x) from unnest(media) x) <> n then raise exception 'Choose each file once.'; end if;
  select * into claim from bubble_private.claim_request('post_to_front', p_request, jsonb_build_object('bubble', p_bubble,
    'headline', head, 'body', words, 'media', to_jsonb(media), 'list', list, 'score', p_score, 'ask', coalesce(p_ask, false), 'thing', thing));
  if claim.replay then return (claim.stored #>> '{}')::uuid; end if;
  if (select count(*) from bubble_private.media_objects m where m.id = any(media) and m.owner_id = uid and m.bubble_id = p_bubble
      and m.state = 'ready' and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> n then
    raise exception 'Choose files that finished uploading.'; end if;
  if thing is not null then
    list := coalesce((select t.list_name from bubble_private.things t where t.bubble_id = p_bubble and lower(t.list_name) = lower(list) limit 1), list, '');
    -- Something already here gets your score instead of a second entry, and its first list if it had none.
    select t.id into tid from bubble_private.things t where t.bubble_id = p_bubble and lower(t.title) = lower(thing)
      and (list = '' or t.list_name = '' or lower(t.list_name) = lower(list)) order by t.list_name = '', t.created_at limit 1 for update;
    if tid is null then
      insert into bubble_private.things (bubble_id, list_name, title, added_by) values (p_bubble, list, thing, uid)
        on conflict (bubble_id, lower(list_name), lower(title)) do update set title = bubble_private.things.title returning id into tid;
    else
      update bubble_private.things set list_name = list where id = tid and list_name = '' and list <> '';
    end if;
    if p_thing is null then
      select title into head from bubble_private.things where id = tid;
      perform bubble_private.save_score(tid, p_score, words);
    else
      perform bubble_private.save_score(tid, p_score, left(btrim(head || E'\n' || words), 2000));
    end if;
  end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body, headline, thing_id, asks)
    values (p_bubble, uid, 'update', words, head, tid, coalesce(p_ask, false)) returning id into pid;
  insert into bubble_private.attachments (media_id, post_id, position)
    select t.id, pid, (t.o - 1)::smallint from unnest(media) with ordinality t(id, o);
  update bubble_private.request_keys set result = to_jsonb(pid) where actor = uid and operation = 'post_to_front' and request_id = p_request;
  return pid;
end $$;

-- Whoever put something forward can move it to another list, or off all of them.
create function public.set_thing_list(p_thing uuid, p_list text) returns void
language plpgsql security definer set search_path = '' as $$
declare t bubble_private.things; list text := btrim(coalesce(p_list, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  t := bubble_private.thing_for(p_thing);
  if t.added_by is distinct from auth.uid() then raise exception 'Only whoever added it can move it.'; end if;
  if length(list) > 40 then raise exception 'Use up to 40 characters for the list.'; end if;
  list := coalesce((select x.list_name from bubble_private.things x where x.bubble_id = t.bubble_id and lower(x.list_name) = lower(list) limit 1), list);
  begin
    update bubble_private.things set list_name = list where id = p_thing;
  exception when unique_violation then raise exception 'That’s already on the list.';
  end;
  perform bubble_private.signal_bubble(t.bubble_id, 'feed');
end $$;

-- Saying you can help, or taking it back. Whoever asked hears about it once.
create function public.offer_help(p_post uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p bubble_private.posts;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.post_bubble(p_post);
  select x.* into p from bubble_private.posts x where x.id = p_post;
  if not p.asks then raise exception 'This post isn’t asking for anything.'; end if;
  if p.author_id = uid then raise exception 'This is your own post.'; end if;
  if coalesce(p_on, false) then
    insert into bubble_private.post_offers (post_id, user_id) values (p_post, uid) on conflict do nothing;
    perform bubble_private.notify(p.author_id, 'offer', 'offer:' || p_post || ':' || uid, null, false, p.bubble_id, uid, p_post, null, null, null, null);
  else
    delete from bubble_private.post_offers where post_id = p_post and user_id = uid;
  end if;
  perform bubble_private.signal_bubble(p.bubble_id, 'feed');
end $$;

revoke all on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text), public.set_thing_list(uuid, text), public.offer_help(uuid, boolean) from public, anon, authenticated;
grant execute on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text), public.set_thing_list(uuid, text), public.offer_help(uuid, boolean) to authenticated;
commit;
