-- Hosts can change a bubble's name, description and vibe after it is made. The cover is set with set_bubble_look.
begin;

create function public.update_bubble_details(p_bubble uuid, p_name text, p_description text, p_vibe text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can edit its details.'; end if;
  if coalesce(length(btrim(p_name)), 0) not between 1 and 60 then raise exception 'Use a bubble name of 1–60 characters.'; end if;
  if length(coalesce(p_description, '')) > 280 then raise exception 'Use a description of up to 280 characters.'; end if;
  if p_vibe is null or p_vibe not in ('chill', 'society') then raise exception 'Choose a vibe: Chill or Society.'; end if;
  update bubble_private.bubbles set name = btrim(p_name), description = coalesce(p_description, ''), vibe = p_vibe
    where id = p_bubble;
  return jsonb_build_object('name', btrim(p_name), 'description', coalesce(p_description, ''), 'vibe', p_vibe);
end $$;
revoke all on function public.update_bubble_details(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.update_bubble_details(uuid, text, text, text) to authenticated;

commit;
