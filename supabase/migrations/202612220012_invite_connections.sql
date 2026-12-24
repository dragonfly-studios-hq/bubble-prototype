begin;

-- Hosts invite people they are already connected to.
--
-- It is an invitation like any other: it shows under the person's Invitations (and notifies them), they accept or
-- decline, and the hosts see it as pending until then. It has no link to share, so the token digest is random and
-- never revealed. The invitee is stored both as invited_user (so the host list can say who was asked) and as
-- claimed_by (so accepting, declining and the Invitations list work exactly as they do for a claimed link).

alter table bubble_private.invitations
  add column invited_user uuid references bubble_private.profiles(user_id) on delete set null;

-- Connections of the host who can be invited: not in the bubble, nobody blocked, and nothing already pending.
create function public.list_invite_candidates(p_bubble uuid, p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can invite people.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('userId', c.user_id, 'displayName', c.display_name)
      order by c.display_name, c.user_id)
    from (select p.user_id, p.display_name from bubble_private.connections_of(uid) o(user_id)
      join bubble_private.profiles p on p.user_id = o.user_id
      join auth.users u on u.id = o.user_id
      where not bubble_private.is_blocked(uid, o.user_id)
        and not bubble_private.is_active_member(p_bubble, o.user_id)
        and not exists (select from bubble_private.invitations i
          where i.bubble_id = p_bubble and i.status = 'pending' and i.expires_at > now()
            and (i.claimed_by = o.user_id or i.email = lower(btrim(u.email))))
      order by p.display_name, p.user_id limit lim) c), '[]'::jsonb);
end $$;

create function public.invite_connection(p_bubble uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can invite people.'; end if;
  if p_user is null or not bubble_private.connected(uid, p_user) or bubble_private.is_blocked(uid, p_user)
    or not exists (select from bubble_private.profiles where user_id = p_user)
    then raise exception 'Person not found.'; end if;
  if bubble_private.is_active_member(p_bubble, p_user) then raise exception 'That person is already a member.'; end if;
  if exists (select from bubble_private.invitations i join auth.users u on u.id = p_user
      where i.bubble_id = p_bubble and i.status = 'pending' and i.expires_at > now()
        and (i.claimed_by = p_user or i.email = lower(btrim(u.email))))
    then raise exception 'That person already has a pending invitation.'; end if;
  if (select count(*) from bubble_private.invitations
      where bubble_id = p_bubble and status = 'pending' and expires_at > now()) >= 50
    then raise exception 'Too many pending invitations. Revoke some first.'; end if;
  insert into bubble_private.invitations (bubble_id, token_digest, invited_by, invited_user, claimed_by)
    values (p_bubble, sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), uid, p_user, p_user)
    returning * into inv;
  return jsonb_build_object('invitationId', inv.id, 'expiresAt', inv.expires_at);
end $$;

-- Invited connections are notified like email invitations, since they are already in the app.
create or replace function bubble_private.invitation_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare invitee uuid;
begin
  if tg_op = 'UPDATE' and new.status <> old.status and new.invited_by is not null then
    perform bubble_private.signal_user(new.invited_by, 'members', new.bubble_id);
  end if;
  if new.email is null and new.invited_user is null then
    if new.claimed_by is not null then perform bubble_private.signal_user(new.claimed_by, 'invitations', new.bubble_id); end if;
    return null;
  end if;
  if new.invited_user is not null then
    invitee := new.invited_user;
  else
    select u.id into invitee from auth.users u
      where lower(btrim(u.email)) = new.email and u.email_confirmed_at is not null
        and exists (select from bubble_private.profiles p where p.user_id = u.id);
  end if;
  if invitee is null then return null; end if;
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform bubble_private.notify(invitee, 'invitation', 'invitation:' || new.id, null, false, new.bubble_id,
      new.invited_by, null, null, null, null, new.id);
  end if;
  perform bubble_private.signal_user(invitee, 'invitations', new.bubble_id);
  return null;
end $$;

-- Pending invitations now say who was asked.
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
        jsonb_build_object('id', r.id, 'email', r.email, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.list_invite_candidates(uuid, integer), public.invite_connection(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.list_invite_candidates(uuid, integer), public.invite_connection(uuid, uuid)
  to authenticated;
commit;
