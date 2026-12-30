-- A bubble has one host and up to two co-hosts. Both are stored as role 'admin' and share the same powers, except that
-- only the host can close the bubble, hand it over, and remove or demote a co-host. The host is `bubbles.host_id`.
begin;

alter table bubble_private.bubbles add column host_id uuid references bubble_private.profiles(user_id) on delete set null;

-- Keeps host_id pointing at an active admin: the host stays while they are one, else the creator, else whoever has been here longest.
create function bubble_private.mend_host(p_bubble uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update bubble_private.bubbles b set host_id = (
      select m.user_id from bubble_private.members m
      where m.bubble_id = b.id and m.status = 'active' and m.role = 'admin'
      order by (m.user_id = b.created_by) desc, m.joined_at, m.user_id limit 1)
    where b.id = p_bubble
      and not exists (select from bubble_private.members m
        where m.bubble_id = b.id and m.user_id = b.host_id and m.status = 'active' and m.role = 'admin');
end $$;

create function bubble_private.keep_host() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.mend_host(coalesce(new.bubble_id, old.bubble_id));
  return null;
end $$;

create trigger members_keep_host after insert or update or delete on bubble_private.members
  for each row execute function bubble_private.keep_host();

select bubble_private.mend_host(id) from bubble_private.bubbles;

create function bubble_private.is_bubble_host(p_bubble uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.bubbles where id = p_bubble and host_id = p_user);
$$;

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
  if bubble_private.is_bubble_host(p_bubble, p_user) then
    raise exception 'The host keeps their role: a bubble needs at least one admin. Hand the bubble to someone else first.'; end if;
  if p_role = 'member' and not bubble_private.is_bubble_host(p_bubble, auth.uid()) then
    raise exception 'Only the host can demote a co-host.'; end if;
  if p_role = 'admin' and bubble_private.admin_count(p_bubble) >= 3 then
    raise exception 'A bubble can have at most three admins: the host and two co-hosts.'; end if;
  if p_role = 'admin' then
    perform bubble_private.lock_host(p_user);
    if bubble_private.hosted_count(p_user) >= 3 then raise exception 'That person already hosts three bubbles.'; end if;
  end if;
  update bubble_private.members set role = p_role where bubble_id = p_bubble and user_id = p_user;
end $$;

create or replace function public.remove_member(p_bubble uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can remove people.'; end if;
  if p_user = auth.uid() then raise exception 'Use leave to remove yourself.'; end if;
  if bubble_private.is_bubble_host(p_bubble, p_user) then raise exception 'Only the host can hand the bubble over, so the host can’t be removed.'; end if;
  if bubble_private.is_admin(p_bubble, p_user) and not bubble_private.is_bubble_host(p_bubble, auth.uid()) then
    raise exception 'Only the host can remove a co-host.'; end if;
  update bubble_private.members set status = 'removed', left_at = now(), role = 'member'
    where bubble_id = p_bubble and user_id = p_user and status = 'active';
  if not found then raise exception 'That person is not an active member.'; end if;
end $$;

create or replace function public.close_bubble(p_bubble uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_bubble_host(p_bubble, auth.uid()) then raise exception 'Only the host can close the bubble.'; end if;
  update bubble_private.invitations set status = 'revoked', resolved_at = now()
    where bubble_id = p_bubble and status = 'pending';
  update bubble_private.bubbles set status = 'closed', closed_at = now() where id = p_bubble;
end $$;

-- The host leaving hands the bubble on: to the person they name, or else the co-host who has been here longest.
create or replace function public.leave_bubble(p_bubble uuid, p_successor uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); successor uuid := p_successor;
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_active_member(p_bubble, uid) then raise exception 'Bubble not found.'; end if;
  if bubble_private.is_bubble_host(p_bubble, uid) then
    if successor is null then
      select m.user_id into successor from bubble_private.members m
        where m.bubble_id = p_bubble and m.status = 'active' and m.role = 'admin' and m.user_id <> uid
        order by m.joined_at, m.user_id limit 1;
    end if;
    if successor is null or successor = uid or not bubble_private.is_active_member(p_bubble, successor) then
      raise exception 'Choose another member to take over as admin, or close the bubble.'; end if;
    if not bubble_private.is_admin(p_bubble, successor) then
      perform bubble_private.lock_host(successor);
      if bubble_private.hosted_count(successor) >= 3 then
        raise exception 'That member already hosts three bubbles. Choose someone else.'; end if;
      update bubble_private.members set role = 'admin' where bubble_id = p_bubble and user_id = successor;
    end if;
    update bubble_private.bubbles set host_id = successor where id = p_bubble;
  end if;
  update bubble_private.members set status = 'left', left_at = now(), role = 'member'
    where bubble_id = p_bubble and user_id = uid;
end $$;

-- The host gives the bubble to another member. They stay on as a co-host.
create function public.transfer_host(p_bubble uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_bubble_host(p_bubble, auth.uid()) then raise exception 'Only the host can hand the bubble over.'; end if;
  if p_user = auth.uid() then raise exception 'You are already the host.'; end if;
  if not bubble_private.is_active_member(p_bubble, p_user) then raise exception 'That person is not an active member.'; end if;
  if not bubble_private.is_admin(p_bubble, p_user) then
    if bubble_private.admin_count(p_bubble) >= 3 then
      raise exception 'A bubble can have at most three admins: demote a co-host first.'; end if;
    perform bubble_private.lock_host(p_user);
    if bubble_private.hosted_count(p_user) >= 3 then raise exception 'That person already hosts three bubbles.'; end if;
    update bubble_private.members set role = 'admin' where bubble_id = p_bubble and user_id = p_user;
  end if;
  update bubble_private.bubbles set host_id = p_user where id = p_bubble;
end $$;
revoke all on function public.transfer_host(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transfer_host(uuid, uuid) to authenticated;

-- As before, plus who the host is.
CREATE OR REPLACE FUNCTION bubble_private.bubble_json(p_bubble uuid, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'description', b.description, 'vibe', b.vibe, 'look', bubble_private.look_json(b.id),
    'hostId', b.host_id,
    'merge', (select jsonb_build_object('night', g.night, 'popsAt', g.pops_at, 'from', jsonb_build_array(g.first_name, g.second_name),
        'other', bubble_private.bubble_card(g.second_bubble, p_viewer) -> 'look')
      from bubble_private.merges g where g.bubble_id = b.id),
    'role', (select m.role from bubble_private.members m where m.bubble_id = b.id and m.user_id = p_viewer),
    'members', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'displayName', p.display_name,
        'role', m.role, 'host', m.user_id = b.host_id) order by p.display_name, m.user_id)
      from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
      where m.bubble_id = b.id and m.status = 'active'), '[]'::jsonb),
    'invitations', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'email', i.email, 'name', ip.display_name,
          'kind', case when i.invited_user is not null then 'person' when i.email is null then 'link' else 'email' end,
          'expiresAt', i.expires_at) order by i.created_at, i.id)
      from bubble_private.invitations i left join bubble_private.profiles ip on ip.user_id = i.invited_user
      where i.bubble_id = b.id and i.status = 'pending' and i.expires_at > now()), '[]'::jsonb) else '[]'::jsonb end,
    'inviteReplies', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'name', rp.display_name, 'reason', i.decline_reason, 'at', i.resolved_at)
        order by i.resolved_at desc, i.id)
      from bubble_private.invitations i left join bubble_private.profiles rp on rp.user_id = i.responder_id
      where i.bubble_id = b.id and i.status = 'declined' and i.resolved_at > now() - interval '30 days'),
      '[]'::jsonb) else '[]'::jsonb end,
    'referrals', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', r.id, 'email', r.email, 'name', r.name, 'why', r.why, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$function$;

commit;
