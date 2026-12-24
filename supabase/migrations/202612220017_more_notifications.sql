begin;

-- More things worth a bell: a reaction to your post or reply, someone new joining one of your bubbles, and a new
-- get-together. Like every notification these point at the thing that happened and are re-judged against current
-- access whenever they are read, so a removed reaction, a member who has left, a cancelled event or a lost
-- membership make them disappear without any cleanup.
--
-- Messages stay out of the bell: the Inbox has its own unread badge. They are still stored (push alerts and read
-- state use them) but are no longer listed, counted or cleared by "mark all read".

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created'));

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
    else false
  end;
$$;

-- A reaction notifies whoever wrote the post or reply it is on, once per person and target however many
-- reactions they leave. Reacting to yourself, or across a block, notifies nobody.
create function bubble_private.reaction_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid; bid uuid; author uuid;
begin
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
create trigger reactions_notify after insert on bubble_private.reactions
  for each row execute function bubble_private.reaction_notifications();

-- Everyone already in the bubble hears about a newcomer. Joining again later is a new arrival.
create function bubble_private.member_joined_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return null; end if;
  for target in select m.user_id from bubble_private.members m
      where m.bubble_id = new.bubble_id and m.status = 'active' and m.user_id <> new.user_id
        and not bubble_private.is_blocked(m.user_id, new.user_id) loop
    perform bubble_private.notify(target, 'member_joined',
      'joined:' || new.bubble_id || ':' || new.user_id || ':' || extract(epoch from new.joined_at)::bigint,
      null, false, new.bubble_id, new.user_id, null, null, null, null, null);
  end loop;
  return null;
end $$;
create trigger members_notify after insert or update on bubble_private.members
  for each row execute function bubble_private.member_joined_notifications();

-- A new get-together (a repeating one counts once, at its first date) tells the rest of the bubble.
create function bubble_private.event_created_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if new.status = 'cancelled' or (new.series_id is not null and new.number is distinct from 1) then return null; end if;
  for target in select m.user_id from bubble_private.members m
      where m.bubble_id = new.bubble_id and m.status = 'active' and m.user_id <> new.organizer_id
        and not bubble_private.is_blocked(m.user_id, new.organizer_id) loop
    perform bubble_private.notify(target, 'event_created', 'event:' || new.id, null, false, new.bubble_id,
      new.organizer_id, null, null, new.id, null, null);
  end loop;
  return null;
end $$;
create trigger events_notify after insert on bubble_private.event_occurrences
  for each row execute function bubble_private.event_created_notifications();

-- The bell lists and counts everything except messages.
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
      where n.user_id = uid and n.kind <> 'message' and bubble_private.notification_visible(n)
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
    where n.user_id = uid and n.kind <> 'message' and n.read_at is null and bubble_private.notification_visible(n) limit 100) c);
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  update bubble_private.notifications n set read_at = now()
    where n.user_id = uid and n.read_at is null and (p_ids is null and n.kind <> 'message' or n.id = any (p_ids));
  perform bubble_private.signal_user(uid, 'notifications');
  return public.notification_count();
end $$;

-- Same as before, with generic push text for the new kinds.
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
        when 'reply' then 'Someone replied to you.'
        when 'reaction' then 'Someone reacted to you.'
        when 'member_joined' then 'Someone new joined your bubble.'
        when 'event_created' then 'A new get-together was planned.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_build_object('kind', n.kind, 'notificationId', n.id));
  end loop;
  return result;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;
commit;
