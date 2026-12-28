-- An invitation says enough about its bubble to decide on: its picture, what it is about and how many are in it. No names.
CREATE OR REPLACE FUNCTION public.get_account(p_invite_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'invitedBy', ip.display_name, 'expiresAt', i.expires_at, 'fromLink', coalesce(i.token_digest = linked, false),
        'bubble', bubble_private.bubble_card(b.id, uid), 'description', b.description,
        'members', (select count(*) from bubble_private.members m where m.bubble_id = b.id and m.status = 'active'))
        order by i.expires_at, i.id)
      from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id
      left join bubble_private.profiles ip on ip.user_id = i.invited_by
      where (i.email = address or i.claimed_by = uid) and i.status = 'pending' and i.expires_at > now()
        and b.status = 'active'), '[]'::jsonb),
    'hosting', bubble_private.hosted_count(uid));
end $function$;
