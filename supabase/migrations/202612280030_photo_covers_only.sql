-- No more stock covers: a bubble shows its own photo, or stays a clear bubble in its colour.
begin;

update bubble_private.bubbles set cover = null where cover <> 'photo';
alter table bubble_private.bubbles drop constraint bubbles_cover_check;
alter table bubble_private.bubbles add constraint bubbles_cover_check check (cover = 'photo');

-- As before, without the stock covers.
CREATE OR REPLACE FUNCTION public.set_bubble_look(p_bubble uuid, p_theme text, p_name_style text, p_grain boolean, p_cover text, p_photo uuid DEFAULT NULL::uuid, p_backdrop text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can change how it looks.'; end if;
  if p_theme is not null and p_theme not in ('pearl', 'midnight', 'lagoon', 'cherry', 'moss', 'butter') then
    raise exception 'Choose a theme.'; end if;
  if p_name_style is null or p_name_style not in ('clean', 'poster', 'classic') then raise exception 'Choose a name style.'; end if;
  if p_grain is null then raise exception 'Choose film grain on or off.'; end if;
  if p_cover is not null and p_cover <> 'photo' then raise exception 'Choose a cover.'; end if;
  if p_backdrop is not null and p_backdrop not in ('foam', 'film') then raise exception 'Choose a backdrop.'; end if;
  if p_photo is not null and p_cover is distinct from 'photo' then raise exception 'Choose a cover.'; end if;

  if p_photo is not null and not exists (select from bubble_private.attachments a
      where a.media_id = p_photo and a.cover_bubble_id = p_bubble) then
    if not exists (select from bubble_private.media_objects m where m.id = p_photo and m.owner_id = uid and m.bubble_id = p_bubble
        and m.state = 'ready' and m.content_type like 'image/%'
        and not exists (select from bubble_private.attachments a where a.media_id = m.id)) then
      raise exception 'Choose a photo that finished uploading.'; end if;
    delete from bubble_private.attachments where cover_bubble_id = p_bubble;
    insert into bubble_private.attachments (media_id, cover_bubble_id, position) values (p_photo, p_bubble, 0);
  elsif p_cover = 'photo' and not exists (select from bubble_private.attachments where cover_bubble_id = p_bubble) then
    raise exception 'Choose a photo for the cover.';
  elsif p_cover is distinct from 'photo' then
    delete from bubble_private.attachments where cover_bubble_id = p_bubble;
  end if;
  update bubble_private.bubbles set theme = p_theme, name_style = p_name_style, grain = p_grain, cover = p_cover,
    backdrop = p_backdrop where id = p_bubble;
  return bubble_private.look_json(p_bubble);
end $function$;

commit;
