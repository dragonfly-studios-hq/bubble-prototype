begin;

-- Replaces the account-beta schema. That schema was never deployed with real users.
drop function if exists public.bubble_account(), public.bubble_save_name(text), public.bubble_create(text),
  public.bubble_invite(uuid, text), public.bubble_accept(uuid), public.bubble_revoke(uuid);
drop schema if exists bubble_private cascade;

-- Only the RPCs below are exposed through the Data API. The browser and iOS app have no table grants.
create schema bubble_private;
revoke all on schema bubble_private from public, anon, authenticated;

create table bubble_private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create table bubble_private.bubbles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  description text not null default '' check (length(description) <= 280),
  status text not null default 'active' check (status in ('active', 'closed')),
  created_by uuid references bubble_private.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create table bubble_private.members (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  user_id uuid not null references bubble_private.profiles on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'active' check (status in ('active', 'left', 'removed')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (bubble_id, user_id)
);
create index on bubble_private.members (user_id) where status = 'active';
create index on bubble_private.members (bubble_id) where status = 'active';

create table bubble_private.referrals (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  referred_by uuid not null references bubble_private.profiles(user_id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_by uuid references bubble_private.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index on bubble_private.referrals (bubble_id, email) where status = 'pending';
create index on bubble_private.referrals (referred_by) where status = 'pending';

create table bubble_private.invitations (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  email text not null,
  token_digest bytea not null unique,
  invited_by uuid references bubble_private.profiles(user_id) on delete set null,
  referral_id uuid references bubble_private.referrals on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'declined')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index on bubble_private.invitations (bubble_id, email) where status = 'pending';
create index on bubble_private.invitations (email) where status = 'pending';

-- Deduplicates mutations by actor, operation and client-generated request id.
create table bubble_private.request_keys (
  actor uuid not null references auth.users(id) on delete cascade,
  operation text not null,
  request_id uuid not null,
  payload_digest bytea not null,
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (actor, operation, request_id)
);

alter table bubble_private.profiles enable row level security;
alter table bubble_private.bubbles enable row level security;
alter table bubble_private.members enable row level security;
alter table bubble_private.referrals enable row level security;
alter table bubble_private.invitations enable row level security;
alter table bubble_private.request_keys enable row level security;
revoke all on all tables in schema bubble_private from public, anon, authenticated;

-- Helpers (not exposed) ---------------------------------------------------------------------------

create function bubble_private.verified_email() returns text
language plpgsql stable set search_path = '' as $$
declare address text;
begin
  select lower(btrim(u.email)) into address from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null;
  if nullif(address, '') is null then raise exception 'Sign in with a verified email first.'; end if;
  return address;
end $$;

create function bubble_private.require_profile() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from bubble_private.profiles where user_id = auth.uid()) then
    raise exception 'Set your display name first.';
  end if;
end $$;

create function bubble_private.normalize_email(p_email text) returns text
language plpgsql immutable set search_path = '' as $$
declare address text := lower(btrim(p_email));
begin
  if address is null or length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise exception 'Enter a valid email address.'; end if;
  return address;
end $$;

-- Serializes every membership change in a bubble. Always lock the bubble before any other row.
create function bubble_private.lock_bubble(p_bubble uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from bubble_private.bubbles where id = p_bubble and status = 'active' for update;
  if not found then raise exception 'Bubble not found.'; end if;
end $$;

create function bubble_private.is_active_member(p_bubble uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.members
    where bubble_id = p_bubble and user_id = p_user and status = 'active');
$$;

create function bubble_private.is_admin(p_bubble uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.members
    where bubble_id = p_bubble and user_id = p_user and status = 'active' and role = 'admin');
$$;

create function bubble_private.admin_count(p_bubble uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from bubble_private.members
    where bubble_id = p_bubble and status = 'active' and role = 'admin';
$$;

-- Returns true when this request id was already applied. Raises if it was reused with other input.
create function bubble_private.claim_request(p_operation text, p_request uuid, p_payload jsonb,
  out replay boolean, out stored jsonb)
language plpgsql set search_path = '' as $$
declare digest bytea := sha256(convert_to(p_payload::text, 'UTF8')); seen record;
begin
  if p_request is null then raise exception 'A request id is required.'; end if;
  insert into bubble_private.request_keys (actor, operation, request_id, payload_digest)
    values (auth.uid(), p_operation, p_request, digest) on conflict do nothing;
  if found then replay := false; return; end if;
  select * into seen from bubble_private.request_keys
    where actor = auth.uid() and operation = p_operation and request_id = p_request;
  if seen.payload_digest <> digest then raise exception 'This request id was already used with different input.'; end if;
  replay := true; stored := seen.result;
end $$;

-- Replaces any pending invitation for the address and returns the only copy of the raw token.
create function bubble_private.issue_invitation(p_bubble uuid, p_email text, p_inviter uuid, p_referral uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); inv record;
begin
  if exists (select from bubble_private.members m join auth.users u on u.id = m.user_id
             where m.bubble_id = p_bubble and m.status = 'active' and lower(btrim(u.email)) = p_email)
    then raise exception 'That person is already a member.'; end if;
  if (select count(*) from bubble_private.invitations
      where bubble_id = p_bubble and status = 'pending' and expires_at > now() and email <> p_email) >= 50
    then raise exception 'Too many pending invitations. Revoke some first.'; end if;
  update bubble_private.invitations set status = 'revoked', resolved_at = now()
    where bubble_id = p_bubble and email = p_email and status = 'pending';
  insert into bubble_private.invitations (bubble_id, email, token_digest, invited_by, referral_id)
    values (p_bubble, p_email, sha256(convert_to(token, 'UTF8')), p_inviter, p_referral) returning * into inv;
  return jsonb_build_object('invitationId', inv.id, 'token', token, 'expiresAt', inv.expires_at);
end $$;

create function bubble_private.bubble_json(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'description', b.description,
    'role', (select m.role from bubble_private.members m where m.bubble_id = b.id and m.user_id = p_viewer),
    'members', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'displayName', p.display_name,
        'role', m.role) order by p.display_name, m.user_id)
      from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
      where m.bubble_id = b.id and m.status = 'active'), '[]'::jsonb),
    'invitations', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'email', i.email, 'expiresAt', i.expires_at) order by i.email)
      from bubble_private.invitations i
      where i.bubble_id = b.id and i.status = 'pending' and i.expires_at > now()), '[]'::jsonb) else '[]'::jsonb end,
    'referrals', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', r.id, 'email', r.email, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

-- RPCs --------------------------------------------------------------------------------------------

create function public.get_account(p_invite_token text default null) returns jsonb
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
        'invitedBy', ip.display_name, 'expiresAt', i.expires_at, 'fromLink', i.token_digest = linked)
        order by i.expires_at, i.id)
      from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id
      left join bubble_private.profiles ip on ip.user_id = i.invited_by
      where i.email = address and i.status = 'pending' and i.expires_at > now() and b.status = 'active'), '[]'::jsonb));
end $$;

create function public.save_profile(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  if coalesce(length(btrim(p_name)), 0) not between 1 and 60 then raise exception 'Use a display name of 1–60 characters.'; end if;
  insert into bubble_private.profiles (user_id, display_name) values (auth.uid(), btrim(p_name))
    on conflict (user_id) do update set display_name = excluded.display_name;
end $$;

create function public.get_profile(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); shared jsonb;
begin
  perform bubble_private.verified_email();
  select coalesce(jsonb_agg(b.name order by b.name), '[]'::jsonb) into shared
    from bubble_private.bubbles b
    where b.status = 'active' and bubble_private.is_active_member(b.id, uid) and bubble_private.is_active_member(b.id, p_user);
  if p_user <> uid and shared = '[]'::jsonb then raise exception 'Profile not available.'; end if;
  return (select jsonb_build_object('userId', p.user_id, 'displayName', p.display_name, 'sharedBubbles', shared)
    from bubble_private.profiles p where p.user_id = p_user);
end $$;

create function public.create_bubble(p_name text, p_description text, p_request uuid) returns jsonb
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
  insert into bubble_private.bubbles (name, description, created_by)
    values (btrim(p_name), coalesce(p_description, ''), auth.uid()) returning id into bid;
  insert into bubble_private.members (bubble_id, user_id, role) values (bid, auth.uid(), 'admin');
  output := jsonb_build_object('bubbleId', bid);
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_bubble' and request_id = p_request;
  return output;
end $$;

create function public.create_invite(p_bubble uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare address text;
begin
  perform bubble_private.verified_email();
  address := bubble_private.normalize_email(p_email);
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can invite people.'; end if;
  return bubble_private.issue_invitation(p_bubble, address, auth.uid(), null);
end $$;

create function public.revoke_invite(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  perform bubble_private.verified_email();
  select bubble_id into bid from bubble_private.invitations where id = p_invitation;
  if bid is null or not bubble_private.is_admin(bid, auth.uid()) then raise exception 'No invitation available to revoke.'; end if;
  perform bubble_private.lock_bubble(bid);
  update bubble_private.invitations set status = 'revoked', resolved_at = now()
    where id = p_invitation and status = 'pending';
  if not found then raise exception 'No invitation available to revoke.'; end if;
end $$;

create function public.accept_invite(p_token text default null, p_invitation uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare address text := bubble_private.verified_email(); bid uuid; inv uuid;
begin
  perform bubble_private.require_profile();
  if (p_token is null) = (p_invitation is null) then raise exception 'Provide an invitation link or an invitation id.'; end if;
  select i.bubble_id into bid from bubble_private.invitations i
    where (p_invitation is null or i.id = p_invitation)
      and (p_token is null or i.token_digest = sha256(convert_to(p_token, 'UTF8')))
      and i.email = address and i.status = 'pending' and i.expires_at > now();
  if bid is null then raise exception 'No active invitation for this account.'; end if;
  perform bubble_private.lock_bubble(bid);
  update bubble_private.invitations i set status = 'accepted', resolved_at = now()
    where i.bubble_id = bid and i.email = address and i.status = 'pending' and i.expires_at > now()
      and (p_invitation is null or i.id = p_invitation)
      and (p_token is null or i.token_digest = sha256(convert_to(p_token, 'UTF8')))
    returning i.id into inv;
  if inv is null then raise exception 'No active invitation for this account.'; end if;
  insert into bubble_private.members (bubble_id, user_id) values (bid, auth.uid())
    on conflict (bubble_id, user_id) do update
      set status = 'active', role = 'member', joined_at = now(), left_at = null
      where bubble_private.members.status <> 'active';
  return jsonb_build_object('bubbleId', bid);
end $$;

create function public.decline_invite(p_invitation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare address text := bubble_private.verified_email();
begin
  update bubble_private.invitations set status = 'declined', resolved_at = now()
    where id = p_invitation and email = address and status = 'pending' and expires_at > now();
  if not found then raise exception 'No active invitation for this account.'; end if;
end $$;

-- Always answers the same way, so a member cannot learn who already belongs to the bubble.
create function public.refer(p_bubble uuid, p_email text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare address text; uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  address := bubble_private.normalize_email(p_email);
  if not bubble_private.is_active_member(p_bubble, uid) then raise exception 'Bubble not found.'; end if;
  if (select count(*) from bubble_private.referrals
      where bubble_id = p_bubble and referred_by = uid and status = 'pending') >= 10
    then raise exception 'You have too many pending referrals. Wait for an admin to review them.'; end if;
  if not exists (select from bubble_private.members m join auth.users u on u.id = m.user_id
                 where m.bubble_id = p_bubble and m.status = 'active' and lower(btrim(u.email)) = address) then
    insert into bubble_private.referrals (bubble_id, referred_by, email) values (p_bubble, uid, address)
      on conflict (bubble_id, email) where status = 'pending' do nothing;
  end if;
  return jsonb_build_object('status', 'pending');
end $$;

create function public.review_referral(p_referral uuid, p_decision text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare bid uuid; ref record; issued jsonb;
begin
  perform bubble_private.verified_email();
  if p_decision not in ('approve', 'decline') then raise exception 'Choose approve or decline.'; end if;
  select bubble_id into bid from bubble_private.referrals where id = p_referral;
  if bid is null or not bubble_private.is_admin(bid, auth.uid()) then raise exception 'No referral available to review.'; end if;
  perform bubble_private.lock_bubble(bid);
  select * into ref from bubble_private.referrals where id = p_referral and status = 'pending' for update;
  if not found then raise exception 'No referral available to review.'; end if;
  if p_decision = 'approve' then
    issued := bubble_private.issue_invitation(bid, ref.email, auth.uid(), ref.id);
  end if;
  update bubble_private.referrals set status = case p_decision when 'approve' then 'approved' else 'declined' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = ref.id;
  return coalesce(issued, jsonb_build_object('status', 'declined'));
end $$;

create function public.set_member_role(p_bubble uuid, p_user uuid, p_role text) returns void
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
  if p_role = 'member' and bubble_private.admin_count(p_bubble) <= 1 then
    raise exception 'A bubble needs at least one admin.'; end if;
  update bubble_private.members set role = p_role where bubble_id = p_bubble and user_id = p_user;
end $$;

-- The last admin must hand over the role in the same transaction, or close the bubble instead.
create function public.leave_bubble(p_bubble uuid, p_successor uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_active_member(p_bubble, uid) then raise exception 'Bubble not found.'; end if;
  if bubble_private.is_admin(p_bubble, uid) and bubble_private.admin_count(p_bubble) = 1 then
    if p_successor is null or p_successor = uid or not bubble_private.is_active_member(p_bubble, p_successor) then
      raise exception 'Choose another member to take over as admin, or close the bubble.'; end if;
    update bubble_private.members set role = 'admin' where bubble_id = p_bubble and user_id = p_successor;
  end if;
  update bubble_private.members set status = 'left', left_at = now(), role = 'member'
    where bubble_id = p_bubble and user_id = uid;
end $$;

create function public.remove_member(p_bubble uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can remove people.'; end if;
  if p_user = auth.uid() then raise exception 'Use leave to remove yourself.'; end if;
  update bubble_private.members set status = 'removed', left_at = now(), role = 'member'
    where bubble_id = p_bubble and user_id = p_user and status = 'active';
  if not found then raise exception 'That person is not an active member.'; end if;
end $$;

create function public.close_bubble(p_bubble uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can close it.'; end if;
  update bubble_private.invitations set status = 'revoked', resolved_at = now()
    where bubble_id = p_bubble and status = 'pending';
  update bubble_private.bubbles set status = 'closed', closed_at = now() where id = p_bubble;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.get_account(text), public.save_profile(text), public.get_profile(uuid), public.create_bubble(text, text, uuid),
  public.create_invite(uuid, text), public.revoke_invite(uuid), public.accept_invite(text, uuid), public.decline_invite(uuid),
  public.refer(uuid, text), public.review_referral(uuid, text), public.set_member_role(uuid, uuid, text),
  public.leave_bubble(uuid, uuid), public.remove_member(uuid, uuid), public.close_bubble(uuid)
  from public, anon, authenticated;
grant execute on function
  public.get_account(text), public.save_profile(text), public.get_profile(uuid), public.create_bubble(text, text, uuid),
  public.create_invite(uuid, text), public.revoke_invite(uuid), public.accept_invite(text, uuid), public.decline_invite(uuid),
  public.refer(uuid, text), public.review_referral(uuid, text), public.set_member_role(uuid, uuid, text),
  public.leave_bubble(uuid, uuid), public.remove_member(uuid, uuid), public.close_bubble(uuid)
  to authenticated;
commit;
