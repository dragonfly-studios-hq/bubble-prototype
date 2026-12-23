begin;

-- Invite links, decline reasons and the host limit.
--
-- A link invitation is an invitation with no email. The host creates it, and the raw token (shown once) is the only
-- thing that identifies it. Whoever opens the link first claims it: from then on it belongs to them, shows in their
-- Invitations, and nobody else can use it. Pasting the link into Join claims and accepts in one step. Either way it
-- is single use and expires after 7 days; the host can revoke it. Email invitations keep working as before.
--
-- Declining can carry an optional reason (up to 144 characters). Only the hosts of that bubble see it.
--
-- Hosts: a person can host at most three bubbles (a bubble already has at most three hosts). The role is still
-- stored as "admin".

alter table bubble_private.invitations alter column email drop not null;
alter table bubble_private.invitations
  add column claimed_by uuid references bubble_private.profiles(user_id) on delete set null,
  add column responder_id uuid references bubble_private.profiles(user_id) on delete set null,
  add column decline_reason text check (decline_reason is null or char_length(decline_reason) <= 144);
create index on bubble_private.invitations (claimed_by) where status = 'pending';

-- Hosts ---------------------------------------------------------------------------------------------------------

create function bubble_private.hosted_count(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
  where m.user_id = p_user and m.status = 'active' and m.role = 'admin' and b.status = 'active';
$$;

-- Serialises changes to one person's hosting, so two bubbles cannot both give them a third seat at once.
-- Always taken after the bubble lock.
create function bubble_private.lock_host(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('host:' || p_user::text, 0));
$$;

create or replace function public.create_bubble(p_name text, p_description text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; bid uuid; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if coalesce(length(btrim(p_name)), 0) not between 1 and 60 then raise exception 'Use a bubble name of 1–60 characters.'; end if;
  if length(coalesce(p_description, '')) > 280 then raise exception 'Use a description of up to 280 characters.'; end if;
  select * into claim from bubble_private.claim_request('create_bubble', p_request,
    jsonb_build_object('name', btrim(p_name), 'description', coalesce(p_description, '')));
  if claim.replay then return claim.stored; end if;
  perform bubble_private.lock_host(auth.uid());
  if bubble_private.hosted_count(auth.uid()) >= 3 then
    raise exception 'You can host at most three bubbles. Hand one over or close it first.'; end if;
  insert into bubble_private.bubbles (name, description, created_by)
    values (btrim(p_name), coalesce(p_description, ''), auth.uid()) returning id into bid;
  insert into bubble_private.members (bubble_id, user_id, role) values (bid, auth.uid(), 'admin');
  output := jsonb_build_object('bubbleId', bid);
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_bubble' and request_id = p_request;
  return output;
end $$;

create or replace function public.set_member_role(p_bubble uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare existing_role text;
begin
  perform bubble_private.verified_email();
  if p_role not in ('admin', 'member') then raise exception 'Choose admin or member.'; end if;
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can change roles.'; end if;
  select role into existing_role from bubble_private.members
    where bubble_id = p_bubble and user_id = p_user and status = 'active';
  if existing_role is null then raise exception 'That person is not an active member.'; end if;
  if existing_role = p_role then return; end if;
  if p_role = 'admin' and bubble_private.admin_count(p_bubble) >= 3 then
    raise exception 'A bubble can have at most three admins.'; end if;
  if p_role = 'admin' then
    perform bubble_private.lock_host(p_user);
    if bubble_private.hosted_count(p_user) >= 3 then raise exception 'That person already hosts three bubbles.'; end if;
  end if;
  if p_role = 'member' and bubble_private.admin_count(p_bubble) <= 1 then
    raise exception 'A bubble needs at least one admin.'; end if;
  update bubble_private.members set role = p_role where bubble_id = p_bubble and user_id = p_user;
end $$;

create or replace function public.leave_bubble(p_bubble uuid, p_successor uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_active_member(p_bubble, uid) then raise exception 'Bubble not found.'; end if;
  if bubble_private.is_admin(p_bubble, uid) and bubble_private.admin_count(p_bubble) = 1 then
    if p_successor is null or p_successor = uid or not bubble_private.is_active_member(p_bubble, p_successor) then
      raise exception 'Choose another member to take over as admin, or close the bubble.'; end if;
    perform bubble_private.lock_host(p_successor);
    if bubble_private.hosted_count(p_successor) >= 3 then
      raise exception 'That member already hosts three bubbles. Choose someone else.'; end if;
    update bubble_private.members set role = 'admin' where bubble_id = p_bubble and user_id = p_successor;
  end if;
  update bubble_private.members set status = 'left', left_at = now(), role = 'member'
    where bubble_id = p_bubble and user_id = uid;
end $$;

-- A bubble only they host passes to the longest-standing member who has a free host seat. If nobody can take it,
-- or nobody else is in it, it closes.
create or replace function public.prepare_account_deletion(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b record; cand record; successor uuid;
begin
  if not exists (select from bubble_private.deletion_requests where user_id = p_user
      and requested_at <= now() - interval '7 days') then
    raise exception 'This account has no deletion due.'; end if;
  for b in select m.bubble_id from bubble_private.members m join bubble_private.bubbles x on x.id = m.bubble_id
      where m.user_id = p_user and m.status = 'active' and m.role = 'admin' and x.status = 'active' order by m.bubble_id loop
    perform bubble_private.lock_bubble(b.bubble_id);
    if bubble_private.admin_count(b.bubble_id) > 1 then continue; end if;
    successor := null;
    for cand in select m.user_id from bubble_private.members m
        where m.bubble_id = b.bubble_id and m.status = 'active' and m.user_id <> p_user
        order by m.joined_at, m.user_id loop
      perform bubble_private.lock_host(cand.user_id);
      if bubble_private.hosted_count(cand.user_id) < 3 then successor := cand.user_id; exit; end if;
    end loop;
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

-- Invitations ---------------------------------------------------------------------------------------------------

-- Replaces any pending email invitation for the address and returns the only copy of the raw token.
create or replace function bubble_private.issue_invitation(p_bubble uuid, p_email text, p_inviter uuid, p_referral uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); inv record;
begin
  if exists (select from bubble_private.members m join auth.users u on u.id = m.user_id
             where m.bubble_id = p_bubble and m.status = 'active' and lower(btrim(u.email)) = p_email)
    then raise exception 'That person is already a member.'; end if;
  if (select count(*) from bubble_private.invitations
      where bubble_id = p_bubble and status = 'pending' and expires_at > now() and email is distinct from p_email) >= 50
    then raise exception 'Too many pending invitations. Revoke some first.'; end if;
  update bubble_private.invitations set status = 'revoked', resolved_at = now()
    where bubble_id = p_bubble and email = p_email and status = 'pending';
  insert into bubble_private.invitations (bubble_id, email, token_digest, invited_by, referral_id)
    values (p_bubble, p_email, sha256(convert_to(token, 'UTF8')), p_inviter, p_referral) returning * into inv;
  return jsonb_build_object('invitationId', inv.id, 'token', token, 'expiresAt', inv.expires_at);
end $$;

create function public.create_invite_link(p_bubble uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); inv record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can invite people.'; end if;
  if (select count(*) from bubble_private.invitations
      where bubble_id = p_bubble and status = 'pending' and expires_at > now()) >= 50
    then raise exception 'Too many pending invitations. Revoke some first.'; end if;
  insert into bubble_private.invitations (bubble_id, token_digest, invited_by)
    values (p_bubble, sha256(convert_to(token, 'UTF8')), auth.uid()) returning * into inv;
  return jsonb_build_object('invitationId', inv.id, 'token', token, 'expiresAt', inv.expires_at);
end $$;

-- Opening a link claims it, so it shows up in your Invitations and nobody else can use it. A link sent to your
-- own email address needs no claim. Every failure reads the same, so a link cannot be probed.
create function public.claim_invite_link(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); uid uuid := auth.uid(); inv record;
begin
  select i.* into inv from bubble_private.invitations i
    join bubble_private.bubbles b on b.id = i.bubble_id and b.status = 'active'
    where i.token_digest = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and i.status = 'pending' and i.expires_at > now()
      and (i.email = address or (i.email is null and (i.claimed_by is null or i.claimed_by = uid)))
    for update of i;
  if not found then
    raise exception 'That invitation link can’t be used. It may have expired or already been used.'; end if;
  if bubble_private.is_active_member(inv.bubble_id, uid) then raise exception 'You’re already in that bubble.'; end if;
  if inv.email is null and inv.claimed_by is null then
    update bubble_private.invitations set claimed_by = uid where id = inv.id;
  end if;
  return jsonb_build_object('invitationId', inv.id);
end $$;

create or replace function public.accept_invite(p_token text default null, p_invitation uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); uid uuid := auth.uid(); bid uuid; inv uuid; digest bytea;
begin
  perform bubble_private.require_profile();
  if (p_token is null) = (p_invitation is null) then raise exception 'Provide an invitation link or an invitation id.'; end if;
  digest := case when p_token is null then null else sha256(convert_to(p_token, 'UTF8')) end;
  select i.bubble_id into bid from bubble_private.invitations i
    where (p_invitation is null or i.id = p_invitation)
      and (digest is null or i.token_digest = digest)
      and (i.email = address or i.claimed_by = uid) and i.status = 'pending' and i.expires_at > now();
  if bid is null then raise exception 'No active invitation for this account.'; end if;
  perform bubble_private.lock_bubble(bid);
  update bubble_private.invitations i set status = 'accepted', resolved_at = now(), responder_id = uid
    where i.bubble_id = bid and (i.email = address or i.claimed_by = uid) and i.status = 'pending' and i.expires_at > now()
      and (p_invitation is null or i.id = p_invitation)
      and (digest is null or i.token_digest = digest)
    returning i.id into inv;
  if inv is null then raise exception 'No active invitation for this account.'; end if;
  insert into bubble_private.members (bubble_id, user_id) values (bid, uid)
    on conflict (bubble_id, user_id) do update
      set status = 'active', role = 'member', joined_at = now(), left_at = null
      where bubble_private.members.status <> 'active';
  return jsonb_build_object('bubbleId', bid);
end $$;

-- Paste-to-join: claims and accepts in one step.
create function public.join_with_link(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.claim_invite_link(p_token);
  return public.accept_invite(p_token, null);
end $$;

drop function public.decline_invite(uuid);
create function public.decline_invite(p_invitation uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); uid uuid := auth.uid(); reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if char_length(coalesce(reason, '')) > 144 then raise exception 'Keep the reason to 144 characters.'; end if;
  update bubble_private.invitations
    set status = 'declined', resolved_at = now(), responder_id = uid, decline_reason = reason
    where id = p_invitation and (email = address or claimed_by = uid) and status = 'pending' and expires_at > now();
  if not found then raise exception 'No active invitation for this account.'; end if;
end $$;

-- Keeps the invitee's app and the inviting host's app up to date. Only email invitations notify, since a link has
-- no invitee until someone opens it.
create or replace function bubble_private.invitation_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare invitee uuid;
begin
  if tg_op = 'UPDATE' and new.status <> old.status and new.invited_by is not null then
    perform bubble_private.signal_user(new.invited_by, 'members', new.bubble_id);
  end if;
  if new.email is null then
    if new.claimed_by is not null then perform bubble_private.signal_user(new.claimed_by, 'invitations', new.bubble_id); end if;
    return null;
  end if;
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

-- Reads ---------------------------------------------------------------------------------------------------------

-- Hosts also see invitations that were declined in the last 30 days, with the reason if one was given.
create or replace function bubble_private.bubble_json(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'description', b.description,
    'role', (select m.role from bubble_private.members m where m.bubble_id = b.id and m.user_id = p_viewer),
    'members', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'displayName', p.display_name,
        'role', m.role) order by p.display_name, m.user_id)
      from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
      where m.bubble_id = b.id and m.status = 'active'), '[]'::jsonb),
    'invitations', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'email', i.email, 'kind', case when i.email is null then 'link' else 'email' end,
          'expiresAt', i.expires_at) order by i.created_at, i.id)
      from bubble_private.invitations i
      where i.bubble_id = b.id and i.status = 'pending' and i.expires_at > now()), '[]'::jsonb) else '[]'::jsonb end,
    'inviteReplies', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'name', rp.display_name, 'reason', i.decline_reason, 'at', i.resolved_at)
        order by i.resolved_at desc, i.id)
      from bubble_private.invitations i left join bubble_private.profiles rp on rp.user_id = i.responder_id
      where i.bubble_id = b.id and i.status = 'declined' and i.resolved_at > now() - interval '30 days'),
      '[]'::jsonb) else '[]'::jsonb end,
    'referrals', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', r.id, 'email', r.email, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

create or replace function public.get_account(p_invite_token text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); uid uuid := auth.uid();
  linked bytea := case when p_invite_token is null then null else sha256(convert_to(p_invite_token, 'UTF8')) end;
begin
  return jsonb_build_object(
    'email', address,
    'displayName', (select p.display_name from bubble_private.profiles p where p.user_id = uid),
    'bubbles', coalesce((select jsonb_agg(bubble_private.bubble_json(b.id, uid) order by b.name, b.id)
      from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.user_id = uid and m.status = 'active' and b.status = 'active'), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'bubbleName', b.name,
        'invitedBy', ip.display_name, 'expiresAt', i.expires_at, 'fromLink', coalesce(i.token_digest = linked, false))
        order by i.expires_at, i.id)
      from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id
      left join bubble_private.profiles ip on ip.user_id = i.invited_by
      where (i.email = address or i.claimed_by = uid) and i.status = 'pending' and i.expires_at > now()
        and b.status = 'active'), '[]'::jsonb),
    'hosting', bubble_private.hosted_count(uid));
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.create_invite_link(uuid), public.claim_invite_link(text), public.join_with_link(text),
  public.decline_invite(uuid, text)
  from public, anon, authenticated;
grant execute on function
  public.create_invite_link(uuid), public.claim_invite_link(text), public.join_with_link(text),
  public.decline_invite(uuid, text)
  to authenticated;
commit;
