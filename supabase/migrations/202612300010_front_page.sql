-- The bubble's own page: what everyone has been up to, the lists they fill together, and what they keep.
--
-- Tea and recs are posts with a headline. A rec is about a thing on one of the bubble's lists: whoever has tried it gives
-- it a score out of ten, and the thing's score is everyone's together. Lists are whatever the bubble calls them.
-- Plans, albums and Lore stay where they are; this reads them all in one go.
begin;

create table bubble_private.things (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles(id) on delete cascade,
  list_name text not null check (length(btrim(list_name)) between 1 and 40),
  title text not null check (length(btrim(title)) between 1 and 80),
  added_by uuid references bubble_private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create unique index things_once on bubble_private.things (bubble_id, lower(list_name), lower(title));
create index on bubble_private.things (added_by);
create table bubble_private.thing_scores (
  thing_id uuid not null references bubble_private.things(id) on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  score numeric(3, 1) not null check (score between 0 and 10),
  words text not null default '' check (length(words) <= 2000),
  created_at timestamptz not null default clock_timestamp(),
  primary key (thing_id, user_id)
);
create index on bubble_private.thing_scores (user_id);
create table bubble_private.thing_wants (
  thing_id uuid not null references bubble_private.things(id) on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (thing_id, user_id)
);
create index on bubble_private.thing_wants (user_id);
alter table bubble_private.things enable row level security;
alter table bubble_private.thing_scores enable row level security;
alter table bubble_private.thing_wants enable row level security;

alter table bubble_private.posts
  add column headline text check (length(btrim(headline)) between 1 and 120),
  add column thing_id uuid references bubble_private.things(id) on delete cascade;
create index on bubble_private.posts (thing_id) where thing_id is not null;

-- An album somebody starts by hand is kept as a night, but nobody planned it, so nobody is told about a plan.
alter table bubble_private.event_occurrences add column album_only boolean not null default false;
create or replace function bubble_private.event_created_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if new.status = 'cancelled' or new.album_only or (new.series_id is not null and new.number is distinct from 1) then return null; end if;
  for target in select m.user_id from bubble_private.members m
      where m.bubble_id = new.bubble_id and m.status = 'active' and m.user_id <> new.organizer_id
        and not bubble_private.is_blocked(m.user_id, new.organizer_id) loop
    perform bubble_private.notify(target, 'event_created', 'event:' || new.id, null, false, new.bubble_id,
      new.organizer_id, null, null, new.id, null, null);
  end loop;
  return null;
end $$;

create function bubble_private.thing_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  select t.bubble_id into bid from bubble_private.things t
    where t.id = case when tg_op = 'DELETE' then old.thing_id else new.thing_id end;
  if bid is not null then perform bubble_private.signal_bubble(bid, 'list'); end if;
  return null;
end $$;
create trigger thing_scores_signal after insert or update or delete on bubble_private.thing_scores
  for each row execute function bubble_private.thing_changed();
create trigger thing_wants_signal after insert or delete on bubble_private.thing_wants
  for each row execute function bubble_private.thing_changed();

-- A thing only its author put forward leaves with their last post about it. Once others have scored it, it is everyone's.
create function bubble_private.drop_lonely_thing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from bubble_private.things t where t.id = old.thing_id and t.added_by = old.author_id
    and not exists (select from bubble_private.posts p where p.thing_id = t.id)
    and not exists (select from bubble_private.thing_scores r where r.thing_id = t.id and r.user_id <> old.author_id);
  return null;
end $$;
create trigger posts_drop_lonely_thing after delete on bubble_private.posts
  for each row when (old.thing_id is not null) execute function bubble_private.drop_lonely_thing();

create function bubble_private.thing_for(p_thing uuid) returns bubble_private.things
language plpgsql stable set search_path = '' as $$
declare t bubble_private.things;
begin
  select x.* into t from bubble_private.things x where x.id = p_thing;
  if t.id is null or not bubble_private.is_active_member(t.bubble_id, auth.uid())
    or not exists (select from bubble_private.bubbles b where b.id = t.bubble_id and b.status = 'active') then
    raise exception 'That isn’t on the list any more.'; end if;
  return t;
end $$;

create function bubble_private.save_score(p_thing uuid, p_score numeric, p_words text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_score is null or p_score not between 0 and 10 then raise exception 'Choose a score from 0 to 10.'; end if;
  if length(btrim(coalesce(p_words, ''))) > 2000 then raise exception 'Use up to 2000 characters.'; end if;
  insert into bubble_private.thing_scores (thing_id, user_id, score, words)
    values (p_thing, auth.uid(), p_score, btrim(coalesce(p_words, '')))
    on conflict (thing_id, user_id) do update set score = excluded.score, words = excluded.words, created_at = clock_timestamp();
  delete from bubble_private.thing_wants where thing_id = p_thing and user_id = auth.uid();
end $$;

-- Posts tea, or a rec when a list is given. Returns the post's id.
create function public.post_to_front(p_bubble uuid, p_headline text, p_body text, p_request uuid, p_media uuid[] default '{}',
  p_list text default null, p_score numeric default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; pid uuid; tid uuid; head text := btrim(coalesce(p_headline, ''));
  words text := btrim(coalesce(p_body, '')); list text := nullif(btrim(coalesce(p_list, '')), '');
  media uuid[] := coalesce(p_media, '{}'); n integer := cardinality(coalesce(p_media, '{}'));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(head) not between 1 and 120 then raise exception 'Use 1–120 characters for the headline.'; end if;
  if length(words) > 2000 then raise exception 'Use up to 2000 characters.'; end if;
  if list is null and p_score is not null then raise exception 'Choose a list.'; end if;
  if length(list) > 40 then raise exception 'Use up to 40 characters for the list.'; end if;
  if list is not null and length(head) > 80 then raise exception 'Use up to 80 characters for its name.'; end if;
  if n > 10 then raise exception 'Use up to 10 photos in a post.'; end if;
  if (select count(distinct x) from unnest(media) x) <> n then raise exception 'Choose each file once.'; end if;
  select * into claim from bubble_private.claim_request('post_to_front', p_request, jsonb_build_object('bubble', p_bubble,
    'headline', head, 'body', words, 'media', to_jsonb(media), 'list', list, 'score', p_score));
  if claim.replay then return (claim.stored #>> '{}')::uuid; end if;
  if (select count(*) from bubble_private.media_objects m where m.id = any(media) and m.owner_id = uid and m.bubble_id = p_bubble
      and m.state = 'ready' and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> n then
    raise exception 'Choose files that finished uploading.'; end if;
  if list is not null then
    -- Something already on that list gets your score instead of a second entry.
    insert into bubble_private.things (bubble_id, list_name, title, added_by) values (p_bubble,
        coalesce((select t.list_name from bubble_private.things t where t.bubble_id = p_bubble and lower(t.list_name) = lower(list) limit 1), list), head, uid)
      on conflict (bubble_id, lower(list_name), lower(title)) do update set title = bubble_private.things.title
      returning id, title into tid, head;
    perform bubble_private.save_score(tid, p_score, words);
  end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body, headline, thing_id)
    values (p_bubble, uid, 'update', words, head, tid) returning id into pid;
  insert into bubble_private.attachments (media_id, post_id, position)
    select t.id, pid, (t.o - 1)::smallint from unnest(media) with ordinality t(id, o);
  update bubble_private.request_keys set result = to_jsonb(pid) where actor = uid and operation = 'post_to_front' and request_id = p_request;
  return pid;
end $$;

create function public.score_thing(p_thing uuid, p_score numeric, p_words text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.thing_for(p_thing);
  perform bubble_private.save_score(p_thing, p_score, p_words);
end $$;

create function public.want_thing(p_thing uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.thing_for(p_thing);
  if coalesce(p_on, false) then
    insert into bubble_private.thing_wants (thing_id, user_id) values (p_thing, auth.uid()) on conflict do nothing;
  else
    delete from bubble_private.thing_wants where thing_id = p_thing and user_id = auth.uid();
  end if;
end $$;

-- An album for something nobody planned here. It is kept as a night that is already over, so it never shows up as a plan.
create function public.start_album(p_bubble uuid, p_title text, p_time_zone text, p_request uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare claim record; eid uuid; name text := btrim(coalesce(p_title, '')); at timestamptz := now() - interval '1 hour';
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(name) not between 1 and 120 then raise exception 'Use 1–120 characters for the title.'; end if;
  if p_time_zone is null or not exists (select from pg_timezone_names where pg_timezone_names.name = p_time_zone) then
    raise exception 'Choose a time zone.'; end if;
  select * into claim from bubble_private.claim_request('start_album', p_request,
    jsonb_build_object('bubble', p_bubble, 'title', name, 'zone', p_time_zone));
  if claim.replay then return (claim.stored #>> '{}')::uuid; end if;
  insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, location_kind, place_open, time_zone, local_time,
      local_date, starts_at, duration_minutes, status, album_only)
    values (p_bubble, auth.uid(), name, 'in_person', true, p_time_zone, (at at time zone p_time_zone)::time(0),
      (at at time zone p_time_zone)::date, at, 15, 'confirmed', true) returning id into eid;
  update bubble_private.request_keys set result = to_jsonb(eid) where actor = auth.uid() and operation = 'start_album' and request_id = p_request;
  return eid;
end $$;

create function bubble_private.photos_json(p_post uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(m.object_key order by a.position), '[]'::jsonb) from bubble_private.attachments a
    join bubble_private.media_objects m on m.id = a.media_id where a.post_id = p_post and m.content_type <> 'video/mp4';
$$;

create function bubble_private.front_post_json(p bubble_private.posts, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'kind', case when o.id is not null then 'plan' when p.thing_id is not null then 'rec' else 'tea' end,
    'by', p.author_id, 'at', p.created_at, 'thingId', p.thing_id,
    'title', coalesce(o.title, p.headline, nullif(left(p.body, 120), ''), 'Photos'),
    'body', case when o.id is not null then o.note when p.headline is null and length(p.body) <= 120 then '' else p.body end,
    'photos', bubble_private.photos_json(p.id),
    'canRemove', o.id is null and (p.author_id = p_viewer or bubble_private.is_admin(p.bubble_id, p_viewer)),
    'loves', (select coalesce(jsonb_agg(x.user_id order by x.created_at), '[]'::jsonb) from bubble_private.reactions x
      where x.post_id = p.id and x.reaction = 'love' and not bubble_private.is_blocked(p_viewer, x.user_id)),
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'by', r.author_id, 'text', r.body) order by r.created_at, r.id), '[]'::jsonb)
      from bubble_private.replies r where r.post_id = p.id and not bubble_private.is_blocked(p_viewer, r.author_id)),
    'plan', case when o.id is not null then jsonb_build_object('eventId', o.id, 'date', o.local_date, 'time', to_char(o.local_time, 'HH24:MI'),
      'place', coalesce(o.place, ''),
      'going', (select coalesce(jsonb_agg(v.user_id order by v.updated_at), '[]'::jsonb) from bubble_private.rsvps v
        where v.occurrence_id = o.id and v.response = 'yes' and bubble_private.is_active_member(o.bubble_id, v.user_id) and not bubble_private.is_blocked(p_viewer, v.user_id)),
      'unsure', (select coalesce(jsonb_agg(v.user_id order by v.updated_at), '[]'::jsonb) from bubble_private.rsvps v
        where v.occurrence_id = o.id and v.response = 'maybe' and bubble_private.is_active_member(o.bubble_id, v.user_id) and not bubble_private.is_blocked(p_viewer, v.user_id))) end)
  from (select 1) one left join bubble_private.event_occurrences o on o.post_id = p.id;
$$;

-- What a post needs to be on the page: not from someone you blocked, and if it is a plan, one with a day that is still on.
create function bubble_private.on_front(p bubble_private.posts, p_viewer uuid) returns boolean
language sql stable set search_path = '' as $$
  select not bubble_private.is_blocked(p_viewer, p.author_id) and p.kind <> 'activity' and (p.kind <> 'plan'
    or exists (select from bubble_private.event_occurrences o where o.post_id = p.id and o.status = 'confirmed'));
$$;

-- The whole page in one read. People are ids throughout; `people` names everyone who appears.
create function public.get_front(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return jsonb_build_object(
    -- Anyone who left keeps their name on what they wrote.
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.display_name, 'here', m.status = 'active') order by p.display_name, m.user_id), '[]'::jsonb)
      from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
      where m.bubble_id = p_bubble and not bubble_private.is_blocked(uid, m.user_id)),
    'posts', (select coalesce(jsonb_agg(bubble_private.front_post_json(p, uid) order by p.created_at desc, p.id), '[]'::jsonb)
      from (select x.* from bubble_private.posts x where x.bubble_id = p_bubble and bubble_private.on_front(x, uid)
        order by x.created_at desc, x.id limit 100) p),
    'things', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'list', t.list_name, 'title', t.title, 'by', t.added_by,
        'photo', (select m.object_key from bubble_private.posts p join bubble_private.attachments a on a.post_id = p.id
          join bubble_private.media_objects m on m.id = a.media_id where p.thing_id = t.id and m.content_type <> 'video/mp4'
            and not bubble_private.is_blocked(uid, p.author_id) order by p.created_at, a.position limit 1),
        'scores', (select coalesce(jsonb_agg(jsonb_build_object('by', r.user_id, 'n', r.score, 'text', r.words) order by r.created_at), '[]'::jsonb)
          from bubble_private.thing_scores r where r.thing_id = t.id and not bubble_private.is_blocked(uid, r.user_id)),
        'wants', (select coalesce(jsonb_agg(w.user_id order by w.created_at), '[]'::jsonb) from bubble_private.thing_wants w
          where w.thing_id = t.id and not bubble_private.is_blocked(uid, w.user_id))) order by t.created_at), '[]'::jsonb)
      from bubble_private.things t where t.bubble_id = p_bubble
        and (t.added_by is null or not bubble_private.is_blocked(uid, t.added_by))),
    'albums', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'at', e.starts_at,
        'canRename', e.status <> 'cancelled' and (e.organizer_id = uid or bubble_private.is_admin(p_bubble, uid)),
        'photos', (select coalesce(jsonb_agg(bubble_private.media_json(f.media) || jsonb_build_object('by', (f.media).owner_id,
          'at', (f.media).created_at) order by f.position), '[]'::jsonb) from bubble_private.album_files(e.id, uid) f
          where (f.media).owner_id is not null)) order by e.starts_at desc, e.id), '[]'::jsonb)
      from (select o.* from bubble_private.event_occurrences o where o.bubble_id = p_bubble and o.starts_at <= now()
          and (o.status = 'confirmed' and o.starts_at > now() - interval '14 days' or exists (select from bubble_private.album_files(o.id, uid)))
        order by o.starts_at desc, o.id limit 100) e),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'text', coalesce(l.body, c.body), 'by', l.said_by, 'story', l.context,
        'at', l.created_at, 'canRemove', bubble_private.can_remove_lore(l, uid)) order by l.created_at desc, l.id), '[]'::jsonb)
      from bubble_private.lore l left join bubble_private.chat_messages c on c.id = l.chat_message_id
      where l.bubble_id = p_bubble and bubble_private.can_see_lore(l, uid) and coalesce(l.body, c.body) <> ''));
end $$;

-- The one card under your bubbles: the newest thing from the last three days in any of them, or else an old album.
-- The album changes once a day.
create function public.get_front_card() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p bubble_private.posts; e bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  select x.* into p from bubble_private.posts x join bubble_private.members m on m.bubble_id = x.bubble_id and m.user_id = uid and m.status = 'active'
    join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
    where x.created_at > now() - interval '3 days' and bubble_private.on_front(x, uid) order by x.created_at desc, x.id limit 1;
  if p.id is not null then
    return jsonb_build_object('kind', 'post', 'bubbleId', p.bubble_id, 'name', (select display_name from bubble_private.profiles where user_id = p.author_id),
      'post', bubble_private.front_post_json(p, uid), 'photo', bubble_private.photos_json(p.id) ->> 0,
      'score', (select round(avg(r.score), 1) from bubble_private.thing_scores r where r.thing_id = p.thing_id and not bubble_private.is_blocked(uid, r.user_id)));
  end if;
  select o.* into e from bubble_private.event_occurrences o join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
    join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
    where o.starts_at < now() - interval '7 days'
      and exists (select from bubble_private.album_files(o.id, uid) f where (f.media).content_type <> 'video/mp4')
    order by md5(o.id::text || current_date::text) limit 1;
  if e.id is null then return null; end if;
  return jsonb_build_object('kind', 'album', 'bubbleId', e.bubble_id, 'albumId', e.id, 'title', e.title, 'at', e.starts_at,
    'photo', (select (f.media).object_key from bubble_private.album_files(e.id, uid) f where (f.media).content_type <> 'video/mp4' order by f.picks desc, f.position limit 1),
    'people', (select jsonb_agg(distinct jsonb_build_object('id', w.user_id, 'name', w.display_name)) from bubble_private.album_files(e.id, uid) f join bubble_private.profiles w on w.user_id = (f.media).owner_id));
end $$;

revoke all on function bubble_private.thing_changed(), bubble_private.drop_lonely_thing(), bubble_private.thing_for(uuid),
  bubble_private.save_score(uuid, numeric, text), bubble_private.photos_json(uuid),
  bubble_private.front_post_json(bubble_private.posts, uuid), bubble_private.on_front(bubble_private.posts, uuid)
  from public, anon, authenticated;
revoke all on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric), public.score_thing(uuid, numeric, text),
  public.want_thing(uuid, boolean), public.start_album(uuid, text, text, uuid), public.get_front(uuid), public.get_front_card()
  from public, anon, authenticated;
grant execute on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric), public.score_thing(uuid, numeric, text),
  public.want_thing(uuid, boolean), public.start_album(uuid, text, text, uuid), public.get_front(uuid), public.get_front_card()
  to authenticated;
commit;
