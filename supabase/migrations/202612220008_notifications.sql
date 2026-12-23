begin;

-- Notifications, push delivery and live updates.
--
-- In-app notifications are rows in bubble_private.notifications that point at the thing that happened
-- (a reply, an invitation, a message thread, an event); they never copy message text or post bodies. Whether a
-- notification is still shown is decided when it is read, from current access, so removed members, declined or
-- expired invitations, cancelled events and answered "No" RSVPs all stop showing without any cleanup job.
--
-- Push goes through an outbox (push_jobs). The send-push Edge Function claims due jobs, rechecks visibility and
-- sends a generic alert through Expo's push service; failures are retried with backoff and then abandoned.
--
-- Live updates are minimal "refresh" signals broadcast on one private channel per user (user:<id>). A signal says
-- what kind of thing changed, never what it contains; the client refetches under its own access. Signals are best
-- effort and never block the change that caused them; clients also refresh when they reconnect.

-- Tables -------------------------------------------------------------------------------------------------

create table bubble_private.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  kind text not null check (kind in ('invitation', 'message', 'reply', 'reminder')),
  bubble_id uuid references bubble_private.bubbles on delete cascade,
  actor_id uuid references bubble_private.profiles(user_id) on delete set null,
  post_id uuid references bubble_private.posts on delete cascade,
  reply_id uuid references bubble_private.replies on delete cascade,
  event_id uuid references bubble_private.event_occurrences on delete cascade,
  thread_id uuid references bubble_private.dm_threads on delete cascade,
  invitation_id uuid references bubble_private.invitations on delete cascade,
  detail text,
  dedupe_key text not null,
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  unique (user_id, dedupe_key)
);
create index on bubble_private.notifications (user_id, created_at desc, id desc);
create index on bubble_private.notifications (user_id, bubble_id) where bubble_id is not null;
create index on bubble_private.notifications (event_id) where event_id is not null;
create index on bubble_private.notifications (thread_id) where thread_id is not null;

create table bubble_private.device_tokens (
  token text primary key check (length(token) between 10 and 300),
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  platform text not null check (platform in ('ios')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index on bubble_private.device_tokens (user_id);

create table bubble_private.push_jobs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references bubble_private.notifications on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  dedupe_key text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'dead')),
  attempts smallint not null default 0,
  run_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, dedupe_key)
);
create index on bubble_private.push_jobs (run_at) where status = 'pending';

alter table bubble_private.notifications enable row level security;
alter table bubble_private.device_tokens enable row level security;
alter table bubble_private.push_jobs enable row level security;
revoke all on bubble_private.notifications, bubble_private.device_tokens, bubble_private.push_jobs
  from public, anon, authenticated;

-- Live signals -------------------------------------------------------------------------------------------

-- Each person may only listen to their own channel, and cannot publish.
create policy "listen to your own signals" on realtime.messages for select to authenticated
  using ((select realtime.topic()) = 'user:' || auth.uid()::text and extension = 'broadcast');

create function bubble_private.signal_user(p_user uuid, p_scope text, p_bubble uuid default null,
  p_thread uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('scope', p_scope, 'bubbleId', p_bubble, 'threadId', p_thread),
    'refresh', 'user:' || p_user::text, true);
exception when others then
  null;
end $$;

create function bubble_private.signal_bubble(p_bubble uuid, p_scope text) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid;
begin
  for member in select m.user_id from bubble_private.members m where m.bubble_id = p_bubble and m.status = 'active' loop
    perform bubble_private.signal_user(member, p_scope, p_bubble);
  end loop;
end $$;

-- Row trigger shared by the bubble content tables: the argument names the scope that changed.
create function bubble_private.signal_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end; bid uuid;
begin
  bid := case tg_table_name
    when 'posts' then (j ->> 'bubble_id')::uuid
    when 'replies' then (select p.bubble_id from bubble_private.posts p where p.id = (j ->> 'post_id')::uuid)
    when 'reactions' then (select p.bubble_id from bubble_private.posts p
      where p.id = coalesce((j ->> 'post_id')::uuid,
        (select r.post_id from bubble_private.replies r where r.id = (j ->> 'reply_id')::uuid)))
    when 'recommendations' then (select p.bubble_id from bubble_private.posts p where p.id = (j ->> 'post_id')::uuid)
    when 'event_occurrences' then (j ->> 'bubble_id')::uuid
    when 'rsvps' then (select e.bubble_id from bubble_private.event_occurrences e where e.id = (j ->> 'occurrence_id')::uuid)
    when 'votes' then (select e.bubble_id from bubble_private.polls p
      join bubble_private.event_occurrences e on e.id = p.occurrence_id where p.id = (j ->> 'poll_id')::uuid)
    when 'bubbles' then (j ->> 'id')::uuid
    else (j ->> 'bubble_id')::uuid
  end;
  if bid is not null then perform bubble_private.signal_bubble(bid, tg_argv[0]); end if;
  return null;
end $$;

create trigger posts_signal after insert or update or delete on bubble_private.posts
  for each row execute function bubble_private.signal_change('feed');
create trigger replies_signal after insert or delete on bubble_private.replies
  for each row execute function bubble_private.signal_change('feed');
create trigger reactions_signal after insert or delete on bubble_private.reactions
  for each row execute function bubble_private.signal_change('feed');
create trigger recommendations_signal after insert or update or delete on bubble_private.recommendations
  for each row execute function bubble_private.signal_change('feed');
create trigger events_signal after insert or update or delete on bubble_private.event_occurrences
  for each row execute function bubble_private.signal_change('events');
create trigger rsvps_signal after insert or update or delete on bubble_private.rsvps
  for each row execute function bubble_private.signal_change('events');
create trigger votes_signal after insert or delete on bubble_private.votes
  for each row execute function bubble_private.signal_change('events');
create trigger bubbles_signal after update on bubble_private.bubbles
  for each row execute function bubble_private.signal_change('members');
create trigger referrals_signal after insert or update on bubble_private.referrals
  for each row execute function bubble_private.signal_change('members');
create trigger invitations_signal after insert or update on bubble_private.invitations
  for each row execute function bubble_private.signal_change('members');

-- Membership changes also reach the person whose access changed, who is no longer (or not yet) an active member.
create function bubble_private.membership_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.signal_bubble(new.bubble_id, 'members');
  perform bubble_private.signal_user(new.user_id, 'members', new.bubble_id);
  if new.status <> 'active' then
    delete from bubble_private.notifications where user_id = new.user_id and bubble_id = new.bubble_id and kind <> 'invitation';
  end if;
  return null;
end $$;
create trigger members_signal after insert or update on bubble_private.members
  for each row execute function bubble_private.membership_changed();

-- Notifications ------------------------------------------------------------------------------------------

-- The only way a notification is created. p_collapse keeps one row per key and moves it to the top again (a busy
-- conversation is one entry); otherwise a repeated key is ignored. Push is queued once per p_push_key.
create function bubble_private.notify(p_user uuid, p_kind text, p_key text, p_push_key text, p_collapse boolean,
  p_bubble uuid, p_actor uuid, p_post uuid, p_reply uuid, p_event uuid, p_thread uuid, p_invitation uuid,
  p_detail text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare nid uuid;
begin
  if p_collapse then
    insert into bubble_private.notifications (user_id, kind, bubble_id, actor_id, post_id, reply_id, event_id, thread_id,
        invitation_id, detail, dedupe_key)
      values (p_user, p_kind, p_bubble, p_actor, p_post, p_reply, p_event, p_thread, p_invitation, p_detail, p_key)
      on conflict (user_id, dedupe_key) do update
        set created_at = clock_timestamp(), read_at = null, actor_id = excluded.actor_id
      returning id into nid;
  else
    insert into bubble_private.notifications (user_id, kind, bubble_id, actor_id, post_id, reply_id, event_id, thread_id,
        invitation_id, detail, dedupe_key)
      values (p_user, p_kind, p_bubble, p_actor, p_post, p_reply, p_event, p_thread, p_invitation, p_detail, p_key)
      on conflict (user_id, dedupe_key) do nothing
      returning id into nid;
  end if;
  if nid is null then return; end if;
  if exists (select from bubble_private.device_tokens where user_id = p_user) then
    insert into bubble_private.push_jobs (notification_id, user_id, dedupe_key)
      values (nid, p_user, coalesce(p_push_key, p_key)) on conflict (user_id, dedupe_key) do nothing;
  end if;
  perform bubble_private.signal_user(p_user, 'notifications');
end $$;

-- Whether the person may still see this notification, judged from current state rather than at creation.
create function bubble_private.notification_visible(n bubble_private.notifications) returns boolean
language sql stable security definer set search_path = '' as $$
  select case n.kind
    when 'invitation' then exists (select from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id and b.status = 'active'
      join auth.users u on u.id = n.user_id
      where i.id = n.invitation_id and i.status = 'pending' and i.expires_at > now()
        and i.email = lower(btrim(u.email)) and u.email_confirmed_at is not null)
    when 'reply' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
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

create function bubble_private.notification_json(n bubble_private.notifications) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'kind', n.kind, 'createdAt', n.created_at, 'readAt', n.read_at,
    'detail', n.detail, 'postId', n.post_id, 'replyId', n.reply_id, 'threadId', n.thread_id,
    'invitationId', n.invitation_id,
    'actor', (select jsonb_build_object('userId', a.user_id, 'displayName', a.display_name)
      from bubble_private.profiles a where a.user_id = n.actor_id),
    'bubble', (select jsonb_build_object('id', b.id, 'name', b.name) from bubble_private.bubbles b where b.id = n.bubble_id),
    'event', (select jsonb_build_object('id', e.id, 'title', e.title, 'startsAt', e.starts_at, 'timeZone', e.time_zone)
      from bubble_private.event_occurrences e where e.id = n.event_id));
$$;

-- A reply notifies the author of the post and, for a nested reply, the author of the reply it answers.
create function bubble_private.reply_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bid uuid; post_author uuid; parent_author uuid; target uuid;
begin
  select p.bubble_id, p.author_id into bid, post_author from bubble_private.posts p where p.id = new.post_id;
  if new.parent_id is not null then
    select r.author_id into parent_author from bubble_private.replies r where r.id = new.parent_id;
  end if;
  for target in select distinct x from unnest(array[post_author, parent_author]) x
      where x is not null and x <> new.author_id and bubble_private.is_active_member(bid, x) loop
    perform bubble_private.notify(target, 'reply', 'reply:' || new.id, null, false, bid, new.author_id, new.post_id,
      new.id, null, null, null);
  end loop;
  return null;
end $$;
create trigger replies_notify after insert on bubble_private.replies
  for each row execute function bubble_private.reply_notifications();

-- One entry per conversation; each message is still its own push.
create function bubble_private.message_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare thread bubble_private.dm_threads; recipient uuid;
begin
  select * into thread from bubble_private.dm_threads where id = new.thread_id;
  recipient := case when thread.user_a = new.sender_id then thread.user_b else thread.user_a end;
  perform bubble_private.notify(recipient, 'message', 'message:' || thread.id, 'message:' || new.id, true, null,
    new.sender_id, null, null, null, thread.id, null);
  perform bubble_private.signal_user(recipient, 'dm', null, thread.id);
  perform bubble_private.signal_user(new.sender_id, 'dm', null, thread.id);
  return null;
end $$;
create trigger messages_notify after insert on bubble_private.messages
  for each row execute function bubble_private.message_notifications();

-- Reading a conversation up to its newest message clears its notification and updates your other devices.
create function bubble_private.read_state_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update bubble_private.notifications n set read_at = now()
    where n.user_id = new.user_id and n.thread_id = new.thread_id and n.read_at is null
      and new.read_seq >= (select t.last_seq from bubble_private.dm_threads t where t.id = new.thread_id);
  perform bubble_private.signal_user(new.user_id, 'dm', null, new.thread_id);
  perform bubble_private.signal_user(new.user_id, 'notifications');
  return null;
end $$;
create trigger read_state_signal after insert or update on bubble_private.dm_read_state
  for each row execute function bubble_private.read_state_changed();

create function bubble_private.block_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  perform bubble_private.signal_user((j ->> 'blocker_id')::uuid, 'dm');
  perform bubble_private.signal_user((j ->> 'blocked_id')::uuid, 'dm');
  return null;
end $$;
create trigger blocks_signal after insert or delete on bubble_private.blocks
  for each row execute function bubble_private.block_changed();

-- An invitation notifies the invitee only if they already have a verified account; everyone else finds it when
-- they sign in. Any change to an invitation tells the invitee's open app to refresh.
create function bubble_private.invitation_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare invitee uuid;
begin
  select u.id into invitee from auth.users u
    where lower(btrim(u.email)) = new.email and u.email_confirmed_at is not null
      and exists (select from bubble_private.profiles p where p.user_id = u.id);
  if invitee is null then return null; end if;
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform bubble_private.notify(invitee, 'invitation', 'invitation:' || new.id, null, false, new.bubble_id,
      new.invited_by, null, null, null, null, new.id);
  end if;
  perform bubble_private.signal_user(invitee, 'invitations', new.bubble_id);
  return null;
end $$;
create trigger invitations_notify after insert or update on bubble_private.invitations
  for each row execute function bubble_private.invitation_notifications();

-- Reminders ----------------------------------------------------------------------------------------------

-- Day-before and hour-before reminders for confirmed events, to members who have not answered No. A reminder is
-- only sent when the event was planned before its window opened, and the key includes the start time so a
-- rescheduled event reminds again. Run every few minutes; running it twice sends nothing twice.
create function bubble_private.enqueue_event_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare e record; m uuid; made integer := 0;
begin
  for e in select o.id, o.bubble_id, o.starts_at, o.created_at, w.label
      from bubble_private.event_occurrences o
      join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
      cross join (values ('24h', interval '24 hours'), ('1h', interval '1 hour')) w(label, span)
      where o.status = 'confirmed' and o.starts_at > now() and o.starts_at <= now() + w.span
        and o.created_at < o.starts_at - w.span loop
    for m in select mb.user_id from bubble_private.members mb
        where mb.bubble_id = e.bubble_id and mb.status = 'active'
          and not exists (select from bubble_private.rsvps r
            where r.occurrence_id = e.id and r.user_id = mb.user_id and r.response = 'no') loop
      perform bubble_private.notify(m, 'reminder', 'reminder:' || e.id || ':' || e.label || ':' || extract(epoch from e.starts_at)::bigint,
        null, false, e.bubble_id, null, null, null, e.id, null, null, e.label);
      made := made + 1;
    end loop;
  end loop;
  return made;
end $$;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-event-reminders', '*/5 * * * *', 'select bubble_private.enqueue_event_reminders()');
  end if;
end $$;

-- Client RPCs --------------------------------------------------------------------------------------------

create function public.list_notifications(p_before_at timestamptz default null, p_before_id uuid default null,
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
      where n.user_id = uid and bubble_private.notification_visible(n)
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

-- Unread notifications you can still see, capped at 100 so the count stays cheap.
create function public.notification_count() returns integer
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  return (select count(*)::integer from (select n.id from bubble_private.notifications n
    where n.user_id = uid and n.read_at is null and bubble_private.notification_visible(n) limit 100) c);
end $$;

-- Marks the listed notifications (or all of them when none are listed) as read. Returns the new unread count.
create function public.mark_notifications_read(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  update bubble_private.notifications n set read_at = now()
    where n.user_id = uid and n.read_at is null and (p_ids is null or n.id = any (p_ids));
  perform bubble_private.signal_user(uid, 'notifications');
  return public.notification_count();
end $$;

-- A device token belongs to whoever registered it last, so handing a phone to another account moves it.
create function public.register_device(p_token text, p_platform text default 'ios') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_token is null or length(p_token) not between 10 and 300 then raise exception 'That device token is not valid.'; end if;
  if p_platform is distinct from 'ios' then raise exception 'That platform is not supported.'; end if;
  insert into bubble_private.device_tokens (token, user_id, platform) values (p_token, auth.uid(), p_platform)
    on conflict (token) do update set user_id = excluded.user_id, last_seen_at = now();
end $$;

create function public.unregister_device(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  delete from bubble_private.device_tokens where token = p_token and user_id = auth.uid();
end $$;

-- Push delivery (service role only, used by the send-push Edge Function) -------------------------------

-- Leases up to p_limit due jobs for two minutes and returns what to send. Jobs whose notification is no longer
-- visible or already read, or whose person has no device left, are dropped here instead of being sent.
create function public.claim_push_jobs(p_limit integer default 20) returns jsonb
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
    if n.id is null or n.read_at is not null or not bubble_private.notification_visible(n) or cardinality(tokens) = 0 then
      update bubble_private.push_jobs set status = 'dead', last_error = 'cancelled' where id = j.id;
      continue;
    end if;
    result := result || jsonb_build_object('jobId', j.id, 'tokens', to_jsonb(tokens), 'title', 'Bubble',
      'body', case n.kind
        when 'invitation' then 'You have a new invitation.'
        when 'message' then 'You have a new message.'
        when 'reply' then 'Someone replied to you.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_build_object('kind', n.kind, 'notificationId', n.id));
  end loop;
  return result;
end $$;

-- p_outcome is sent, retry or dead. Retries back off by 2, 4, 8 and 16 minutes, then the job is abandoned.
-- Tokens the push service says no longer exist are deleted.
create function public.finish_push_job(p_job uuid, p_outcome text, p_error text default null,
  p_bad_tokens text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome not in ('sent', 'retry', 'dead') then raise exception 'Unknown outcome.'; end if;
  delete from bubble_private.device_tokens where token = any (coalesce(p_bad_tokens, '{}'));
  update bubble_private.push_jobs j set
    status = case when p_outcome = 'sent' then 'sent' when p_outcome = 'dead' or j.attempts >= 5 then 'dead' else 'pending' end,
    sent_at = case when p_outcome = 'sent' then now() end,
    run_at = case when p_outcome = 'retry' then now() + make_interval(mins => power(2, j.attempts)::integer) else j.run_at end,
    last_error = left(p_error, 500)
    where j.id = p_job;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.list_notifications(timestamptz, uuid, integer), public.notification_count(),
  public.mark_notifications_read(uuid[]), public.register_device(text, text), public.unregister_device(text),
  public.claim_push_jobs(integer), public.finish_push_job(uuid, text, text, text[])
  from public, anon, authenticated;
grant execute on function
  public.list_notifications(timestamptz, uuid, integer), public.notification_count(),
  public.mark_notifications_read(uuid[]), public.register_device(text, text), public.unregister_device(text)
  to authenticated;
grant execute on function public.claim_push_jobs(integer), public.finish_push_job(uuid, text, text, text[])
  to service_role;
commit;
