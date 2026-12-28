-- Albums: every night keeps the photos and videos people took, for the whole bubble.
--
-- An album is a get-together's pictures, so nothing has to be made or named. This gives each one room for a whole night,
-- and lets everyone choose one photo of the night. The most chosen one leads the album.
begin;

alter table bubble_private.attachments drop constraint attachments_position_check,
  add constraint attachments_position_check check (position >= 0 and (position <= 19 or occurrence_id is not null));

create table bubble_private.album_picks (
  occurrence_id uuid not null references bubble_private.event_occurrences(id) on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  media_id uuid not null references bubble_private.attachments(media_id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (occurrence_id, user_id)
);
create index on bubble_private.album_picks (media_id);
create index on bubble_private.album_picks (user_id);
alter table bubble_private.album_picks enable row level security;

create function bubble_private.album_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  select o.bubble_id into bid from bubble_private.event_occurrences o
    where o.id = case when tg_op = 'DELETE' then old.occurrence_id else new.occurrence_id end;
  if bid is not null then perform bubble_private.signal_bubble(bid, 'events'); end if;
  return null;
end $$;
create trigger album_picks_signal after insert or delete or update on bubble_private.album_picks
  for each row execute function bubble_private.album_changed();
-- Once for each batch, however many files are in it.
create function bubble_private.pictures_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  for bid in select distinct o.bubble_id from changed c join bubble_private.event_occurrences o on o.id = c.occurrence_id loop
    perform bubble_private.signal_bubble(bid, 'events');
  end loop;
  return null;
end $$;
create trigger pictures_added after insert on bubble_private.attachments
  referencing new table as changed for each statement execute function bubble_private.pictures_changed();
create trigger pictures_removed after delete on bubble_private.attachments
  referencing old table as changed for each statement execute function bubble_private.pictures_changed();

-- What the viewer may see of an album: everything except files from people they blocked, or who blocked them.
create function bubble_private.album_files(p_event uuid, p_viewer uuid)
  returns table (media bubble_private.media_objects, "position" smallint, picks integer)
language sql stable set search_path = '' as $$
  select m, a.position, (select count(*)::integer from bubble_private.album_picks p where p.media_id = m.id
      and exists (select from bubble_private.event_occurrences o where o.id = p_event and bubble_private.is_active_member(o.bubble_id, p.user_id)))
  from bubble_private.attachments a join bubble_private.media_objects m on m.id = a.media_id
  where a.occurrence_id = p_event and not coalesce(bubble_private.is_blocked(p_viewer, m.owner_id), false);
$$;

-- An album in a list: its best five for the front, photos before videos.
create function bubble_private.album_card(o bubble_private.event_occurrences, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  with files as materialized (select * from bubble_private.album_files(o.id, p_viewer))
  select jsonb_build_object('eventId', o.id, 'bubbleId', o.bubble_id, 'title', o.title, 'at', o.starts_at,
    'photos', (select count(*) from files f where (f.media).content_type <> 'video/mp4'),
    'videos', (select count(*) from files f where (f.media).content_type = 'video/mp4'),
    'people', (select count(distinct (f.media).owner_id) from files f),
    'mine', (select count(*) from files f where (f.media).owner_id = p_viewer),
    'front', coalesce((select jsonb_agg(bubble_private.media_json(t.media) order by t.n) from (
        select f.media, row_number() over (order by (f.media).content_type = 'video/mp4', f.picks desc, f.position) n from files f) t
      where t.n <= 5), '[]'::jsonb));
$$;

-- Every night with something in it, newest first, and the last two weeks' nights still waiting for their first photo.
create function public.list_albums(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(bubble_private.album_card(e, uid) order by e.starts_at desc, e.id)
    from (select o.* from bubble_private.event_occurrences o
      where o.bubble_id = p_bubble and o.starts_at <= now()
        and (o.status = 'confirmed' and o.starts_at > now() - interval '14 days'
          or exists (select from bubble_private.album_files(o.id, uid)))
      order by o.starts_at desc, o.id limit 200) e), '[]'::jsonb);
end $$;

create function bubble_private.album_json(o bubble_private.event_occurrences, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select bubble_private.album_card(o, p_viewer) || jsonb_build_object(
    'open', o.status = 'confirmed' and o.starts_at <= now(),
    'files', coalesce((select jsonb_agg(bubble_private.media_json(f.media) || jsonb_build_object(
        'by', bubble_private.person_json((f.media).owner_id), 'picks', f.picks,
        'picked', exists (select from bubble_private.album_picks p where p.media_id = (f.media).id and p.user_id = p_viewer),
        'canRemove', (f.media).owner_id = p_viewer or o.organizer_id = p_viewer or bubble_private.is_admin(o.bubble_id, p_viewer))
        order by f.position) from bubble_private.album_files(o.id, p_viewer) f), '[]'::jsonb),
    -- Whoever was there and hasn't added anything yet.
    'waitingFor', coalesce((select jsonb_agg(bubble_private.person_json(w.user_id) order by w.user_id) from (
        select r.user_id from bubble_private.rsvps r where r.occurrence_id = o.id and r.response = 'yes'
        union select v.user_id from bubble_private.event_arrivals v where v.occurrence_id = o.id
        union select o.organizer_id) w
      where w.user_id <> p_viewer and bubble_private.is_active_member(o.bubble_id, w.user_id)
        and not coalesce(bubble_private.is_blocked(p_viewer, w.user_id), false)
        and not exists (select from bubble_private.attachments a join bubble_private.media_objects m on m.id = a.media_id
          where a.occurrence_id = o.id and m.owner_id = w.user_id)), '[]'::jsonb));
$$;

create function public.get_album(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  return bubble_private.album_json(bubble_private.event_for(p_event), auth.uid());
end $$;

-- Your photo of the night: one for each album. Choosing another moves it.
create function public.pick_photo(p_media uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); eid uuid; o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  select a.occurrence_id into eid from bubble_private.attachments a where a.media_id = p_media and a.occurrence_id is not null;
  if eid is null then raise exception 'Picture not found.'; end if;
  o := bubble_private.event_for(eid);
  if not exists (select from bubble_private.album_files(eid, uid) f where (f.media).id = p_media) then raise exception 'Picture not found.'; end if;
  if coalesce(p_on, false) then
    insert into bubble_private.album_picks (occurrence_id, user_id, media_id) values (eid, uid, p_media)
      on conflict (occurrence_id, user_id) do update set media_id = excluded.media_id, created_at = clock_timestamp()
        where album_picks.media_id <> excluded.media_id;
  else
    delete from bubble_private.album_picks where media_id = p_media and user_id = uid;
  end if;
  return bubble_private.album_json(o, uid);
end $$;

-- As before, with room for 200 files and up to 20 at a time.
create or replace function public.add_event_media(p_event uuid, p_media uuid[], p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; claim record; output jsonb; media uuid[] := coalesce(p_media, '{}');
  media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0); used integer;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  if media_count = 0 then raise exception 'Choose at least one file.'; end if;
  if media_count > 20 then raise exception 'Use up to 20 files at a time.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  select * into claim from bubble_private.claim_request('add_event_media', p_request,
    jsonb_build_object('event', p_event, 'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;
  select count(*) into used from bubble_private.attachments where occurrence_id = p_event;
  if used + media_count > 200 then raise exception 'Use up to 200 pictures for a gathering.'; end if;
  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = auth.uid() and m.bubble_id = o.bubble_id and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;
  insert into bubble_private.attachments (media_id, occurrence_id, position)
    select t.id, p_event, coalesce((select max(a.position) + 1 from bubble_private.attachments a where a.occurrence_id = p_event), 0) + (t.n - 1)::integer
    from unnest(media) with ordinality as t(id, n);
  output := bubble_private.event_json(p_event, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'add_event_media' and request_id = p_request;
  return output;
end $$;

revoke all on table bubble_private.album_picks from public, anon, authenticated;
revoke all on function bubble_private.album_changed(), bubble_private.pictures_changed(), bubble_private.album_files(uuid, uuid),
  bubble_private.album_card(bubble_private.event_occurrences, uuid), bubble_private.album_json(bubble_private.event_occurrences, uuid)
  from public, anon, authenticated;
revoke all on function public.list_albums(uuid), public.get_album(uuid), public.pick_photo(uuid, boolean) from public, anon, authenticated;
grant execute on function public.list_albums(uuid), public.get_album(uuid), public.pick_photo(uuid, boolean) to authenticated;
commit;
