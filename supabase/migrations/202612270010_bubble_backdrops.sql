-- The moving backdrop inside a bubble. Null means nobody has picked one yet, so the app gives the bubble a steady one of
-- its own, the same way it does for themes.
alter table bubble_private.bubbles add column backdrop text check (backdrop in ('foam', 'film'));

create or replace function bubble_private.look_json(p_bubble uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('theme', b.theme, 'nameStyle', b.name_style, 'grain', b.grain, 'backdrop', b.backdrop,
    'cover', case when b.cover = 'photo' and m.id is null then null else b.cover end,
    'photo', case when b.cover = 'photo' and m.id is not null then bubble_private.media_json(m) end)
  from bubble_private.bubbles b
  left join bubble_private.attachments a on a.cover_bubble_id = b.id
  left join bubble_private.media_objects m on m.id = a.media_id
  where b.id = p_bubble;
$$;

drop function public.set_bubble_look(uuid, text, text, boolean, text, uuid);
-- Hosts choose how a bubble looks. A 'photo' cover takes a ready photo upload the first time; leave p_photo out to
-- keep the one it has. Any other cover lets go of the old photo.
create function public.set_bubble_look(p_bubble uuid, p_theme text, p_name_style text, p_grain boolean, p_cover text,
  p_photo uuid default null, p_backdrop text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
  if p_cover is not null and p_cover not in ('candles', 'disco', 'dusk', 'pool', 'photo') then raise exception 'Choose a cover.'; end if;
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
end $$;

revoke all on function public.set_bubble_look(uuid, text, text, boolean, text, uuid, text) from public, anon;
grant execute on function public.set_bubble_look(uuid, text, text, boolean, text, uuid, text) to authenticated;
