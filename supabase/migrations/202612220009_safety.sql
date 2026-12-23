begin;

-- Safety and privacy: muting a bubble, reporting content, and deleting your account.
--
-- Muting: a muted bubble sends no push alerts. Its notifications still appear in the in-app inbox, so nothing is
-- lost; only the interruption is. The mute is checked when a push is queued (notify) and again when it is about to
-- be sent (claim_push_jobs), so muting also stops alerts that were already waiting. Invitations and direct messages
-- belong to no bubble and are never muted; blocking is the control for people.
--
-- Reports: any member can report a post or reply in a bubble they belong to, and any participant can report a
-- message they received. Reports about posts and replies are reviewed by that bubble's admins, who can remove the
-- content or dismiss the report. Reports about private messages never reach a bubble admin: they go to a queue
-- readable only with the service role (the beta operator). Each report keeps a short copy of what was reported so a
-- later edit cannot erase the evidence; closing a message report deletes that copy. Reporters are not shown to the
-- person reported or to bubble admins.
--
-- Account deletion: a request starts a seven day grace period that the person can cancel. When it ends, the
-- delete-accounts Edge Function hands any bubble the person alone administers to its longest-standing member (or
-- closes it when nobody else is in it), detaches the person's files so cleanup-media removes them, and deletes the
-- account. Everything they wrote goes with it, through the foreign keys.

-- Mute ---------------------------------------------------------------------------------------------------

create table bubble_private.mutes (
  user_id uuid not null references bubble_private.profiles on delete cascade,
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, bubble_id)
);
alter table bubble_private.mutes enable row level security;
revoke all on bubble_private.mutes from public, anon, authenticated;

create function bubble_private.is_muted(p_user uuid, p_bubble uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_bubble is not null and exists (select from bubble_private.mutes where user_id = p_user and bubble_id = p_bubble);
$$;

-- Same body as before, except that a muted bubble queues no push.
create or replace function bubble_private.notify(p_user uuid, p_kind text, p_key text, p_push_key text, p_collapse boolean,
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
  if not bubble_private.is_muted(p_user, p_bubble)
      and exists (select from bubble_private.device_tokens where user_id = p_user) then
    insert into bubble_private.push_jobs (notification_id, user_id, dedupe_key)
      values (nid, p_user, coalesce(p_push_key, p_key)) on conflict (user_id, dedupe_key) do nothing;
  end if;
  perform bubble_private.signal_user(p_user, 'notifications');
end $$;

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
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_build_object('kind', n.kind, 'notificationId', n.id));
  end loop;
  return result;
end $$;

-- The bubbles you have muted, ignoring any you have since left or that were closed.
create function public.list_mutes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  return coalesce((select jsonb_agg(mu.bubble_id order by mu.created_at, mu.bubble_id)
    from bubble_private.mutes mu join bubble_private.bubbles b on b.id = mu.bubble_id and b.status = 'active'
    where mu.user_id = auth.uid() and bubble_private.is_active_member(mu.bubble_id, auth.uid())), '[]'::jsonb);
end $$;

-- Mutes or unmutes one bubble you belong to. Returns every bubble you have muted.
create function public.set_mute(p_bubble uuid, p_muted boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_muted is null then raise exception 'Choose mute or unmute.'; end if;
  delete from bubble_private.mutes mu where mu.user_id = uid
    and not exists (select from bubble_private.members m where m.bubble_id = mu.bubble_id and m.user_id = uid and m.status = 'active');
  if not bubble_private.is_active_member(p_bubble, uid)
      or not exists (select from bubble_private.bubbles where id = p_bubble and status = 'active') then
    raise exception 'Bubble not found.'; end if;
  if p_muted then
    insert into bubble_private.mutes (user_id, bubble_id) values (uid, p_bubble) on conflict do nothing;
  else
    delete from bubble_private.mutes where user_id = uid and bubble_id = p_bubble;
  end if;
  return public.list_mutes();
end $$;

-- Reports ------------------------------------------------------------------------------------------------

create table bubble_private.reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('post', 'reply', 'message')),
  -- Kept when the reporter or the content is later deleted; the copy below is what a reviewer can still see.
  reporter_id uuid references bubble_private.profiles(user_id) on delete set null,
  author_id uuid references bubble_private.profiles(user_id) on delete set null,
  bubble_id uuid references bubble_private.bubbles on delete cascade,
  post_id uuid references bubble_private.posts on delete set null,
  reply_id uuid references bubble_private.replies on delete set null,
  message_id uuid references bubble_private.messages on delete set null,
  target_key text not null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'other')),
  detail text not null default '' check (length(detail) <= 500),
  excerpt text check (length(excerpt) <= 300),
  status text not null default 'open' check (status in ('open', 'dismissed', 'actioned')),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  resolved_by uuid references bubble_private.profiles(user_id) on delete set null,
  check ((kind = 'message') = (bubble_id is null)),
  check (num_nonnulls(post_id, reply_id, message_id) <= 1)
);
-- One open report per person and target: reporting again changes nothing.
create unique index on bubble_private.reports (reporter_id, target_key) where status = 'open';
create index on bubble_private.reports (bubble_id, created_at, id) where status = 'open' and bubble_id is not null;
create index on bubble_private.reports (created_at, id) where status = 'open' and kind = 'message';
create index on bubble_private.reports (target_key) where status = 'open';
alter table bubble_private.reports enable row level security;
revoke all on bubble_private.reports from public, anon, authenticated;

-- Reports a post, a reply or a message you received. Exactly one target. Safe to repeat.
create function public.report_content(p_post uuid, p_reply uuid, p_message uuid, p_reason text, p_detail text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid; author uuid; rbody text; rkind text; rkey text; rid uuid; admin_id uuid;
  note text := btrim(coalesce(p_detail, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if num_nonnulls(p_post, p_reply, p_message) <> 1 then raise exception 'Choose one thing to report.'; end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'other') then
    raise exception 'Choose a reason.'; end if;
  if length(note) > 500 then raise exception 'Use up to 500 characters of detail.'; end if;

  if p_message is not null then
    select m.sender_id, m.body into author, rbody from bubble_private.messages m
      join bubble_private.dm_threads t on t.id = m.thread_id
      where m.id = p_message and uid in (t.user_a, t.user_b);
    if author is null then raise exception 'Message not found.'; end if;
    if author = uid then raise exception 'You can’t report your own message.'; end if;
    rkind := 'message'; rkey := 'message:' || p_message;
  else
    if p_post is not null then
      select p.bubble_id, p.author_id, p.body into bid, author, rbody from bubble_private.posts p where p.id = p_post;
      rkind := 'post'; rkey := 'post:' || p_post;
    else
      select p.bubble_id, r.author_id, r.body into bid, author, rbody from bubble_private.replies r
        join bubble_private.posts p on p.id = r.post_id where r.id = p_reply;
      rkind := 'reply'; rkey := 'reply:' || p_reply;
    end if;
    if bid is null or not bubble_private.is_active_member(bid, uid)
        or not exists (select from bubble_private.bubbles where id = bid and status = 'active') then
      raise exception 'Content not found.'; end if;
    if author = uid then raise exception 'You can’t report your own post. Delete it instead.'; end if;
  end if;

  select x.id into rid from bubble_private.reports x where x.reporter_id = uid and x.target_key = rkey and x.status = 'open';
  if rid is not null then return jsonb_build_object('id', rid, 'status', 'received'); end if;
  if (select count(*) from bubble_private.reports x where x.reporter_id = uid and x.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have sent a lot of reports today. Try again tomorrow.'; end if;

  insert into bubble_private.reports (kind, reporter_id, author_id, bubble_id, post_id, reply_id, message_id, target_key,
      reason, detail, excerpt)
    values (rkind, uid, author, bid, p_post, p_reply, p_message, rkey, p_reason, note, left(rbody, 300))
    returning id into rid;
  if bid is not null then
    for admin_id in select m.user_id from bubble_private.members m
        where m.bubble_id = bid and m.status = 'active' and m.role = 'admin' and m.user_id <> uid loop
      perform bubble_private.signal_user(admin_id, 'members', bid);
    end loop;
  end if;
  return jsonb_build_object('id', rid, 'status', 'received');
end $$;

-- Open reports about posts and replies in a bubble, for its admins only. Reports whose content is already gone
-- are not listed.
create function public.list_reports(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can see reports.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'reason', r.reason, 'detail', r.detail,
      'excerpt', coalesce(case r.kind when 'post' then (select p.body from bubble_private.posts p where p.id = r.post_id)
        else (select x.body from bubble_private.replies x where x.id = r.reply_id) end, r.excerpt),
      'postId', coalesce(r.post_id, (select x.post_id from bubble_private.replies x where x.id = r.reply_id)),
      'replyId', r.reply_id, 'createdAt', r.created_at,
      'author', (select jsonb_build_object('userId', a.user_id, 'displayName', a.display_name)
        from bubble_private.profiles a where a.user_id = r.author_id)) order by r.created_at, r.id)
    from bubble_private.reports r
    where r.bubble_id = p_bubble and r.status = 'open' and r.kind in ('post', 'reply')
      and (r.post_id is not null or r.reply_id is not null)), '[]'::jsonb);
end $$;

-- Removes the reported content or keeps it. Either way every open report about the same thing is closed.
create function public.resolve_report(p_report uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare r bubble_private.reports;
begin
  perform bubble_private.verified_email();
  if p_action is null or p_action not in ('remove', 'dismiss') then raise exception 'Choose remove or keep.'; end if;
  select * into r from bubble_private.reports where id = p_report and kind in ('post', 'reply');
  if not found then raise exception 'Report not found.'; end if;
  perform bubble_private.lock_bubble(r.bubble_id);
  if not bubble_private.is_admin(r.bubble_id, auth.uid()) then raise exception 'Only a bubble admin can review reports.'; end if;
  if r.status <> 'open' then return; end if;
  if p_action = 'remove' then
    if r.post_id is not null then delete from bubble_private.posts where id = r.post_id;
    elsif r.reply_id is not null then delete from bubble_private.replies where id = r.reply_id; end if;
  end if;
  update bubble_private.reports set status = case when p_action = 'remove' then 'actioned' else 'dismissed' end,
      resolved_at = now(), resolved_by = auth.uid()
    where target_key = r.target_key and status = 'open';
end $$;

-- Private-message reports, for the beta operator (service role only).
create function public.operator_reports(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'reason', t.reason, 'detail', t.detail, 'excerpt', t.excerpt,
      'reporterId', t.reporter_id, 'authorId', t.author_id, 'messageId', t.message_id, 'createdAt', t.created_at)
    order by t.created_at, t.id), '[]'::jsonb)
  from (select * from bubble_private.reports where kind = 'message' and status = 'open'
    order by created_at, id limit least(greatest(coalesce(p_limit, 50), 1), 200)) t;
$$;

-- Closing a report deletes the copy of the message it kept.
create function public.close_operator_report(p_report uuid, p_outcome text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('dismissed', 'actioned') then raise exception 'Choose dismissed or actioned.'; end if;
  update bubble_private.reports set status = p_outcome, resolved_at = now(), excerpt = null, detail = ''
    where id = p_report and kind = 'message' and status = 'open';
  if not found then raise exception 'Report not found.'; end if;
end $$;

-- Account deletion --------------------------------------------------------------------------------------

-- A person's files must survive the account just long enough for cleanup-media to remove them from storage.
alter table bubble_private.media_objects alter column owner_id drop not null;
alter table bubble_private.media_objects drop constraint media_objects_owner_id_fkey;
alter table bubble_private.media_objects add constraint media_objects_owner_id_fkey
  foreign key (owner_id) references bubble_private.profiles(user_id) on delete set null;

create table bubble_private.deletion_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table bubble_private.deletion_requests enable row level security;
revoke all on bubble_private.deletion_requests from public, anon, authenticated;

create function bubble_private.deletion_json(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('requestedAt', d.requested_at, 'deleteAfter', d.requested_at + interval '7 days')
  from bubble_private.deletion_requests d where d.user_id = p_user;
$$;

-- Your pending request, or null.
create function public.get_account_deletion() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  return bubble_private.deletion_json(auth.uid());
end $$;

-- Starts the seven day grace period. Asking again keeps the original date.
create function public.request_account_deletion() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  insert into bubble_private.deletion_requests (user_id) values (auth.uid()) on conflict do nothing;
  return bubble_private.deletion_json(auth.uid());
end $$;

create function public.cancel_account_deletion() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  delete from bubble_private.deletion_requests where user_id = auth.uid();
end $$;

-- Accounts whose grace period has ended (service role only).
create function public.due_account_deletions(p_limit integer default 20) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t.user_id), '[]'::jsonb)
  from (select user_id from bubble_private.deletion_requests
    where requested_at <= now() - interval '7 days' order by requested_at, user_id
    limit least(greatest(coalesce(p_limit, 20), 1), 100)) t;
$$;

-- Leaves nothing behind that needs the account: bubbles it alone administers pass to the longest-standing member
-- (or close when it is the only member), and its files are detached so cleanup-media can remove them. The caller
-- then deletes the auth user, which removes everything else through the foreign keys. Safe to repeat.
create function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b record; successor uuid;
begin
  if not exists (select from bubble_private.deletion_requests where user_id = p_user
      and requested_at <= now() - interval '7 days') then
    raise exception 'This account has no deletion due.'; end if;
  for b in select m.bubble_id from bubble_private.members m join bubble_private.bubbles x on x.id = m.bubble_id
      where m.user_id = p_user and m.status = 'active' and m.role = 'admin' and x.status = 'active' order by m.bubble_id loop
    perform bubble_private.lock_bubble(b.bubble_id);
    if bubble_private.admin_count(b.bubble_id) > 1 then continue; end if;
    select m.user_id into successor from bubble_private.members m
      where m.bubble_id = b.bubble_id and m.status = 'active' and m.user_id <> p_user
      order by m.joined_at, m.user_id limit 1;
    if successor is not null then
      update bubble_private.members set role = 'admin' where bubble_id = b.bubble_id and user_id = successor;
    else
      update bubble_private.invitations set status = 'revoked', resolved_at = now()
        where bubble_id = b.bubble_id and status = 'pending';
      update bubble_private.bubbles set status = 'closed', closed_at = now() where id = b.bubble_id;
    end if;
  end loop;
  delete from bubble_private.attachments a using bubble_private.media_objects m
    where m.id = a.media_id and m.owner_id = p_user;
  update bubble_private.media_objects set released_at = coalesce(released_at, clock_timestamp()) where owner_id = p_user;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.set_mute(uuid, boolean), public.list_mutes(), public.report_content(uuid, uuid, uuid, text, text),
  public.list_reports(uuid), public.resolve_report(uuid, text), public.operator_reports(integer),
  public.close_operator_report(uuid, text), public.get_account_deletion(), public.request_account_deletion(),
  public.cancel_account_deletion(), public.due_account_deletions(integer), public.prepare_account_deletion(uuid),
  public.claim_push_jobs(integer)
  from public, anon, authenticated;
grant execute on function
  public.set_mute(uuid, boolean), public.list_mutes(), public.report_content(uuid, uuid, uuid, text, text),
  public.list_reports(uuid), public.resolve_report(uuid, text), public.get_account_deletion(),
  public.request_account_deletion(), public.cancel_account_deletion()
  to authenticated;
grant execute on function
  public.operator_reports(integer), public.close_operator_report(uuid, text), public.due_account_deletions(integer),
  public.prepare_account_deletion(uuid), public.claim_push_jobs(integer)
  to service_role;
commit;
