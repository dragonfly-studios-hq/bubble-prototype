-- A bubble has a vibe: Chill (informal) or Society (formal). It is picked when the bubble is made.
begin;

alter table bubble_private.bubbles add column vibe text not null default 'chill' check (vibe in ('chill', 'society'));

drop function public.create_bubble(text, text, uuid);
create function public.create_bubble(p_name text, p_description text, p_request uuid, p_vibe text default 'chill') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; bid uuid; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if coalesce(length(btrim(p_name)), 0) not between 1 and 60 then raise exception 'Use a bubble name of 1–60 characters.'; end if;
  if length(coalesce(p_description, '')) > 280 then raise exception 'Use a description of up to 280 characters.'; end if;
  if p_vibe is null or p_vibe not in ('chill', 'society') then raise exception 'Choose a vibe: Chill or Society.'; end if;
  select * into claim from bubble_private.claim_request('create_bubble', p_request,
    jsonb_build_object('name', btrim(p_name), 'description', coalesce(p_description, ''), 'vibe', p_vibe));
  if claim.replay then return claim.stored; end if;
  perform bubble_private.lock_host(auth.uid());
  if bubble_private.hosted_count(auth.uid()) >= 3 then
    raise exception 'You can host at most three bubbles. Hand one over or close it first.'; end if;
  insert into bubble_private.bubbles (name, description, vibe, created_by)
    values (btrim(p_name), coalesce(p_description, ''), p_vibe, auth.uid()) returning id into bid;
  insert into bubble_private.members (bubble_id, user_id, role) values (bid, auth.uid(), 'admin');
  output := jsonb_build_object('bubbleId', bid);
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_bubble' and request_id = p_request;
  return output;
end $$;
revoke all on function public.create_bubble(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.create_bubble(text, text, uuid, text) to authenticated;

-- As before, plus the vibe.
CREATE OR REPLACE FUNCTION bubble_private.bubble_json(p_bubble uuid, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'description', b.description, 'vibe', b.vibe, 'look', bubble_private.look_json(b.id),
    'merge', (select jsonb_build_object('night', g.night, 'popsAt', g.pops_at, 'from', jsonb_build_array(g.first_name, g.second_name),
        'other', bubble_private.bubble_card(g.second_bubble, p_viewer) -> 'look')
      from bubble_private.merges g where g.bubble_id = b.id),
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
        jsonb_build_object('id', r.id, 'email', r.email, 'name', r.name, 'why', r.why, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$function$;

commit;
