-- Plans: each date option has its own start time and optional length, and a place can carry map coordinates.
--
--   * poll_options.duration_minutes: a date option's own length (null: the plan's, as before).
--   * event_occurrences.place_lat/place_lng and poll_options.latitude/longitude: where a chosen place is on a map.
--
-- create_event takes p_times and p_durations, one per date and in the same order as p_dates (a null time is p_time, a
-- null length is no length), and p_place_lat/p_place_lng or p_places_lat/p_places_lng for the place or places.
-- Picking a date applies that option's start time and length; picking a place applies its coordinates.

alter table bubble_private.poll_options
  add column duration_minutes integer check (duration_minutes between 15 and 1440),
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180),
  add constraint poll_options_coordinates_check check ((latitude is null) = (longitude is null));

alter table bubble_private.event_occurrences
  add column place_lat double precision check (place_lat between -90 and 90),
  add column place_lng double precision check (place_lng between -180 and 180),
  add constraint event_occurrences_coordinates_check check (
    (place_lat is null) = (place_lng is null) and (place is not null or place_lat is null));

-- JSON --------------------------------------------------------------------------------------------------

create or replace function bubble_private.event_json(p_event uuid, p_viewer uuid, p_detail boolean default true) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'bubbleId', o.bubble_id, 'title', o.title, 'status', o.status,
    'startsAt', o.starts_at, 'timeZone', o.time_zone, 'localDate', o.local_date, 'localTime', to_char(o.local_time, 'HH24:MI'),
    'durationMinutes', o.duration_minutes, 'locationKind', o.location_kind, 'place', o.place, 'placeOpen', o.place_open,
    'placeLat', o.place_lat, 'placeLng', o.place_lng,
    'organizerId', o.organizer_id, 'organizerName', pr.display_name, 'postId', o.post_id,
    'cover', (select jsonb_build_object('id', md.id, 'path', md.object_key, 'contentType', md.content_type,
        'byteSize', md.byte_size, 'durationMs', md.duration_ms, 'width', md.width, 'height', md.height)
      from bubble_private.media_objects md where md.id = o.cover_media_id),
    'series', case when o.series_id is not null then
      jsonb_build_object('id', o.series_id, 'frequency', s.frequency, 'number', o.number, 'count', s.occurrence_count) end,
    'myResponse', (select r.response from bubble_private.rsvps r where r.occurrence_id = o.id and r.user_id = p_viewer),
    'counts', (select jsonb_build_object('yes', count(*) filter (where r.response = 'yes'),
        'maybe', count(*) filter (where r.response = 'maybe'), 'no', count(*) filter (where r.response = 'no'))
      from bubble_private.rsvps r join bubble_private.members m
        on m.bubble_id = o.bubble_id and m.user_id = r.user_id and m.status = 'active'
      where r.occurrence_id = o.id))
  || case when not p_detail then '{}'::jsonb else jsonb_build_object(
    'note', o.note, 'link', o.link, 'version', o.version, 'createdAt', o.created_at, 'editedAt', o.edited_at,
    'reminderMinutes', o.reminder_minutes,
    'responses', (select coalesce(jsonb_agg(jsonb_build_object('userId', r.user_id, 'name', rp.display_name,
        'response', r.response) order by rp.display_name, r.user_id), '[]'::jsonb)
      from bubble_private.rsvps r join bubble_private.profiles rp on rp.user_id = r.user_id
      join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = r.user_id and m.status = 'active'
      where r.occurrence_id = o.id),
    'polls', (select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'kind', pl.kind, 'closed', pl.closed_at is not null,
        'closesAt', pl.closes_at,
        'options', (select coalesce(jsonb_agg(jsonb_build_object('id', po.id, 'label', po.label, 'startsAt', po.starts_at,
            'localDate', (po.starts_at at time zone o.time_zone)::date,
            'durationMinutes', po.duration_minutes, 'latitude', po.latitude, 'longitude', po.longitude,
            'chosen', po.chosen,
            'votes', (select count(*) from bubble_private.votes v join bubble_private.members m
                on m.bubble_id = o.bubble_id and m.user_id = v.user_id and m.status = 'active' where v.option_id = po.id),
            'mine', exists (select from bubble_private.votes v where v.option_id = po.id and v.user_id = p_viewer),
            'voters', (select coalesce(jsonb_agg(jsonb_build_object('userId', v.user_id, 'name', vp.display_name)
                order by vp.display_name, v.user_id), '[]'::jsonb)
              from bubble_private.votes v join bubble_private.profiles vp on vp.user_id = v.user_id
              join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = v.user_id and m.status = 'active'
              where v.option_id = po.id)) order by po.position), '[]'::jsonb)
          from bubble_private.poll_options po where po.poll_id = pl.id)) order by pl.kind), '[]'::jsonb)
      from bubble_private.polls pl where pl.occurrence_id = o.id),
    'attachments', (select coalesce(jsonb_agg(jsonb_build_object('id', md.id, 'path', md.object_key,
        'contentType', md.content_type, 'byteSize', md.byte_size, 'durationMs', md.duration_ms,
        'width', md.width, 'height', md.height, 'ownerId', md.owner_id) order by t.position), '[]'::jsonb)
      from bubble_private.attachments t join bubble_private.media_objects md on md.id = t.media_id
      where t.occurrence_id = o.id)) end
  from bubble_private.event_occurrences o
  join bubble_private.profiles pr on pr.user_id = o.organizer_id
  left join bubble_private.event_series s on s.id = o.series_id
  where o.id = p_event;
$$;

-- Creating -------------------------------------------------------------------------------------------------

-- As before, except that every date can have its own start time and length (p_times and p_durations, one per date in
-- the order of p_dates), and places can have coordinates (p_place_lat/p_place_lng for one place, p_places_lat and
-- p_places_lng in the order of p_places for several). With p_durations given, a date's length is only the one given
-- for it; without, every date has p_duration_minutes. The voting deadline must be before the earliest date starts.
drop function public.create_event(uuid, text, text, text, time, date[], uuid, text, text, text, integer, text, integer,
  text[], text[], timestamptz, integer, uuid, text);
create function public.create_event(p_bubble uuid, p_title text, p_location_kind text, p_time_zone text, p_time time,
  p_dates date[], p_request uuid, p_note text default '', p_place text default null, p_link text default null,
  p_duration_minutes integer default null, p_repeat text default null, p_count integer default null,
  p_choices text[] default '{}', p_places text[] default '{}', p_poll_closes timestamptz default null,
  p_reminder integer default 120, p_cover uuid default null, p_description text default '',
  p_times time[] default null, p_durations integer[] default null,
  p_place_lat double precision default null, p_place_lng double precision default null,
  p_places_lat double precision[] default null, p_places_lng double precision[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claim record; output jsonb; first_id uuid; new_series uuid; ids uuid[]; new_post uuid;
  new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_description text := btrim(coalesce(p_description, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  dates date[]; slot_times time[]; slot_durations integer[]; choices text[]; places text[]; place_lats double precision[];
  place_lngs double precision[]; today date; polling boolean; first_start timestamptz; single_duration integer;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for the title.'; end if;
  if length(new_note) > 1000 then raise exception 'Use up to 1000 characters for the note.'; end if;
  if length(new_description) > 2000 then raise exception 'Use up to 2000 characters for the description.'; end if;
  if p_location_kind is null or p_location_kind not in ('in_person', 'online') then
    raise exception 'Choose in person or online.'; end if;
  if new_place is not null and length(new_place) > 200 then raise exception 'Use up to 200 characters for the place.'; end if;
  if (p_place_lat is null) <> (p_place_lng is null) or p_place_lat not between -90 and 90
    or p_place_lng not between -180 and 180 then raise exception 'Choose a place on the map.'; end if;
  if new_link is not null and (new_link !~ '^https://[^[:space:]]+$' or length(new_link) > 500) then
    raise exception 'Enter a link that starts with https://.'; end if;
  select coalesce(array_agg(c order by n), '{}'), coalesce(array_agg(la order by n), '{}'), coalesce(array_agg(lo order by n), '{}')
    into places, place_lats, place_lngs
    from (select btrim(x) c, n, p_places_lat[n::integer] la, p_places_lng[n::integer] lo
      from unnest(coalesce(p_places, '{}')) with ordinality t(x, n) where btrim(x) <> '') y;
  if exists (select from unnest(places) c where length(c) > 200) then
    raise exception 'Use up to 200 characters for the place.'; end if;
  if exists (select from unnest(place_lats, place_lngs) c(la, lo)
      where (la is null) <> (lo is null) or la not between -90 and 90 or lo not between -180 and 180) then
    raise exception 'Choose a place on the map.'; end if;
  if (select count(distinct lower(c)) from unnest(places) c) <> coalesce(array_length(places, 1), 0) then
    raise exception 'Choose different places.'; end if;
  if coalesce(array_length(places, 1), 0) = 1 or coalesce(array_length(places, 1), 0) > 10 then
    raise exception 'Choose 2–10 places, or enter one.'; end if;
  if coalesce(array_length(places, 1), 0) > 0 then
    if p_location_kind <> 'in_person' then raise exception 'Choose in person to let people vote on places.'; end if;
    if new_place is not null then raise exception 'Enter a place, or let people vote on several.'; end if;
  elsif p_location_kind = 'in_person' and new_place is null then raise exception 'Enter a place for the event.';
  end if;
  if p_location_kind = 'online' and new_link is null then raise exception 'Enter a link for the event.'; end if;
  if p_time_zone is null or not exists (select from pg_timezone_names where name = p_time_zone) then
    raise exception 'Choose a time zone.'; end if;
  if p_time is null then raise exception 'Choose a start time.'; end if;
  if p_duration_minutes is not null and p_duration_minutes not between 15 and 1440 then
    raise exception 'Choose a length between 15 minutes and 24 hours.'; end if;
  if exists (select from unnest(coalesce(p_durations, '{}')) d where d is not null and d not between 15 and 1440) then
    raise exception 'Choose a length between 15 minutes and 24 hours.'; end if;
  if p_reminder is not null and p_reminder not between 5 and 10080 then
    raise exception 'Choose when to remind people.'; end if;
  if coalesce(array_length(p_dates, 1), 0) = 0 then raise exception 'Choose a date.'; end if;
  if coalesce(array_length(p_times, 1), 0) > array_length(p_dates, 1)
    or coalesce(array_length(p_durations, 1), 0) > array_length(p_dates, 1) then
    raise exception 'Choose a start time for each date.'; end if;
  select array_agg(s.d order by s.d), array_agg(s.t order by s.d), array_agg(s.du order by s.d)
    into dates, slot_times, slot_durations
    from (select x.d, coalesce(x.t, p_time) t, x.du
      from unnest(p_dates, coalesce(p_times, '{}'::time[]), coalesce(p_durations, '{}'::integer[])) x(d, t, du)) s;
  if (select count(distinct d) from unnest(dates) d) <> array_length(dates, 1) then raise exception 'Choose different dates.'; end if;
  if array_length(dates, 1) > 10 then raise exception 'Choose up to 10 dates.'; end if;
  today := (now() at time zone p_time_zone)::date;
  if dates[1] < today - 1 or dates[array_length(dates, 1)] > today + 1827 then
    raise exception 'Choose dates from yesterday to five years ahead.'; end if;
  single_duration := case when p_durations is null then p_duration_minutes else slot_durations[1] end;
  if p_repeat is not null then
    if p_repeat not in ('daily', 'weekly', 'fortnightly', 'monthly') then raise exception 'Choose how often it repeats.'; end if;
    if array_length(dates, 1) <> 1 then raise exception 'Choose one date to repeat.'; end if;
    if p_count is null or p_count not between 2 and 52 then raise exception 'Choose 2–52 gatherings.'; end if;
    if coalesce(array_length(places, 1), 0) > 0 then raise exception 'A repeating plan can’t vote on places.'; end if;
  elsif p_count is not null then
    raise exception 'Choose how often it repeats.';
  end if;
  select coalesce(array_agg(c order by n), '{}') into choices
    from (select btrim(x) c, n from unnest(coalesce(p_choices, '{}')) with ordinality t(x, n) where btrim(x) <> '') y;
  if exists (select from unnest(choices) c where length(c) > 80) then
    raise exception 'Use up to 80 characters for each option.'; end if;
  if (select count(distinct lower(c)) from unnest(choices) c) <> coalesce(array_length(choices, 1), 0) then
    raise exception 'Choose different options.'; end if;
  if coalesce(array_length(choices, 1), 0) = 1 or coalesce(array_length(choices, 1), 0) > 10 then
    raise exception 'Choose 2–10 options, or none.'; end if;
  polling := array_length(dates, 1) > 1 or coalesce(array_length(places, 1), 0) > 1;
  select min(bubble_private.local_start(d.day, d.at, p_time_zone)) into first_start
    from unnest(dates, slot_times) d(day, at);
  if polling then
    if p_poll_closes is null then raise exception 'Choose when voting closes.'; end if;
    if p_poll_closes <= now() then raise exception 'Choose a voting deadline that has not passed.'; end if;
    if p_poll_closes >= first_start then raise exception 'Choose a voting deadline before the plan starts.'; end if;
  elsif p_poll_closes is not null then
    raise exception 'Choose no voting deadline for a plan without a poll.';
  end if;
  perform bubble_private.require_member(p_bubble);
  if p_cover is not null and not exists (select from bubble_private.media_objects m
      where m.id = p_cover and m.owner_id = auth.uid() and m.bubble_id = p_bubble and m.state = 'ready'
        and m.content_type like 'image/%'
        and not exists (select from bubble_private.attachments a where a.media_id = m.id)
        and not exists (select from bubble_private.event_occurrences e where e.cover_media_id = m.id)) then
    raise exception 'Choose a cover picture that finished uploading.'; end if;
  select * into claim from bubble_private.claim_request('create_event', p_request,
    jsonb_build_object('bubble', p_bubble, 'title', new_title, 'note', new_note, 'kind', p_location_kind,
      'place', new_place, 'link', new_link, 'zone', p_time_zone, 'time', p_time, 'dates', to_jsonb(dates),
      'times', to_jsonb(slot_times), 'durations', to_jsonb(slot_durations), 'duration', p_duration_minutes,
      'repeat', p_repeat, 'count', p_count, 'choices', to_jsonb(choices), 'places', to_jsonb(places),
      'placeLat', p_place_lat, 'placeLng', p_place_lng, 'placeLats', to_jsonb(place_lats), 'placeLngs', to_jsonb(place_lngs),
      'closes', p_poll_closes, 'reminder', p_reminder, 'cover', p_cover, 'description', new_description));
  if claim.replay then return claim.stored; end if;

  if new_place is null then p_place_lat := null; p_place_lng := null; end if;

  if p_repeat is not null then
    insert into bubble_private.event_series (bubble_id, organizer_id, frequency, occurrence_count, time_zone, local_time, anchor_date)
      values (p_bubble, auth.uid(), p_repeat, p_count, p_time_zone, slot_times[1], dates[1]) returning id into new_series;
    with made as (
      insert into bubble_private.event_occurrences (bubble_id, series_id, number, organizer_id, title, note, location_kind,
          place, place_lat, place_lng, link, time_zone, local_time, local_date, starts_at, duration_minutes, status,
          reminder_minutes, cover_media_id)
        select p_bubble, new_series, (i + 1)::smallint, auth.uid(), new_title, new_note, p_location_kind, new_place,
          p_place_lat, p_place_lng, new_link, p_time_zone, slot_times[1], bubble_private.series_date(dates[1], p_repeat, i),
          bubble_private.local_start(bubble_private.series_date(dates[1], p_repeat, i), slot_times[1], p_time_zone),
          single_duration, 'confirmed', p_reminder, case when i = 0 then p_cover end
        from generate_series(0, p_count - 1) i returning id)
    select array_agg(id) into ids from made;
    select id into first_id from bubble_private.event_occurrences where series_id = new_series and number = 1;
  elsif array_length(dates, 1) = 1 then
    insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, note, location_kind, place, place_lat,
        place_lng, link, time_zone, local_time, local_date, starts_at, duration_minutes, status, place_open,
        reminder_minutes, cover_media_id)
      values (p_bubble, auth.uid(), new_title, new_note, p_location_kind, new_place, p_place_lat, p_place_lng, new_link,
        p_time_zone, slot_times[1], dates[1], first_start, single_duration, 'confirmed',
        coalesce(array_length(places, 1), 0) > 0, p_reminder, p_cover)
      returning id into first_id;
    ids := array[first_id];
  else
    insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, note, location_kind, place, place_lat,
        place_lng, link, time_zone, local_time, duration_minutes, status, place_open, reminder_minutes, cover_media_id)
      values (p_bubble, auth.uid(), new_title, new_note, p_location_kind, new_place, p_place_lat, p_place_lng, new_link,
        p_time_zone, slot_times[1], p_duration_minutes, 'proposed', coalesce(array_length(places, 1), 0) > 0,
        p_reminder, p_cover)
      returning id into first_id;
    ids := array[first_id];
    with poll as (insert into bubble_private.polls (occurrence_id, kind, closes_at) values (first_id, 'date', p_poll_closes) returning id)
    insert into bubble_private.poll_options (poll_id, kind, starts_at, duration_minutes, position)
      select poll.id, 'date', bubble_private.local_start(d.day, d.at, p_time_zone),
        case when p_durations is null then p_duration_minutes else d.length end, (d.n - 1)::smallint
      from poll cross join unnest(dates, slot_times, slot_durations) with ordinality d(day, at, length, n);
  end if;

  if coalesce(array_length(places, 1), 0) > 0 then
    with poll as (insert into bubble_private.polls (occurrence_id, kind, closes_at) values (first_id, 'place', p_poll_closes) returning id)
    insert into bubble_private.poll_options (poll_id, kind, label, latitude, longitude, position)
      select poll.id, 'place', c.label, c.lat, c.lng, (c.n - 1)::smallint
      from poll cross join unnest(places, place_lats, place_lngs) with ordinality c(label, lat, lng, n);
  end if;

  if coalesce(array_length(choices, 1), 0) > 0 then
    insert into bubble_private.polls (occurrence_id, kind) select id, 'choice' from unnest(ids) id;
    insert into bubble_private.poll_options (poll_id, kind, label, position)
      select pl.id, 'choice', c.label, (c.n - 1)::smallint from bubble_private.polls pl
      cross join unnest(choices) with ordinality c(label, n)
      where pl.occurrence_id = any(ids) and pl.kind = 'choice';
  end if;

  if p_repeat is null then
    insert into bubble_private.posts (bubble_id, author_id, kind, body)
      values (p_bubble, auth.uid(), 'plan', coalesce(nullif(new_description, ''), new_title)) returning id into new_post;
    update bubble_private.event_occurrences set post_id = new_post where id = first_id;
  end if;

  output := bubble_private.event_json(first_id, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_event' and request_id = p_request;
  return output;
end $$;

-- Deciding -------------------------------------------------------------------------------------------------

-- As before, except that a date also brings its own start time and length (when it has one), and a place brings its
-- coordinates.
create or replace function public.finalize_event(p_event uuid, p_option uuid, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; picked record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  perform bubble_private.require_event_manager(o);
  if o.version <> p_version then raise exception 'This event was changed by someone else. Reload and try again.'; end if;
  if o.status = 'cancelled' then raise exception 'Choose an event that is not cancelled.'; end if;
  select po.id, po.kind, po.label, po.starts_at, po.poll_id, po.duration_minutes, po.latitude, po.longitude into picked
    from bubble_private.poll_options po join bubble_private.polls pl on pl.id = po.poll_id
    where po.id = p_option and pl.occurrence_id = p_event and pl.kind in ('date', 'place') and pl.closed_at is null;
  if picked.id is null then raise exception 'Choose one of the options that is still open.'; end if;
  update bubble_private.poll_options set chosen = true where id = picked.id;
  update bubble_private.polls set closed_at = clock_timestamp() where id = picked.poll_id;
  if picked.kind = 'date' then
    update bubble_private.event_occurrences set status = 'confirmed', starts_at = picked.starts_at,
      local_date = (picked.starts_at at time zone o.time_zone)::date, local_time = (picked.starts_at at time zone o.time_zone)::time,
      duration_minutes = coalesce(picked.duration_minutes, o.duration_minutes), version = version + 1, edited_at = now()
      where id = p_event;
  else
    update bubble_private.event_occurrences set place = picked.label, place_lat = picked.latitude, place_lng = picked.longitude,
      place_open = false, version = version + 1, edited_at = now() where id = p_event;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Editing -------------------------------------------------------------------------------------------------

-- As before, plus the place's coordinates. They are kept while the place is unchanged and none are given, and
-- otherwise replaced by the ones given (none: the place has no pin).
drop function public.edit_event(uuid, text, text, text, text, text, date, time, integer, integer);
create function public.edit_event(p_event uuid, p_title text, p_note text, p_location_kind text, p_place text, p_link text,
  p_date date, p_time time, p_duration_minutes integer, p_version integer,
  p_place_lat double precision default null, p_place_lng double precision default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  new_date date; new_time time; new_start timestamptz; today date; still_open boolean;
  new_lat double precision; new_lng double precision;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  perform bubble_private.require_event_manager(o);
  if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for the title.'; end if;
  if length(new_note) > 1000 then raise exception 'Use up to 1000 characters for the note.'; end if;
  if p_location_kind is null or p_location_kind not in ('in_person', 'online') then
    raise exception 'Choose in person or online.'; end if;
  if new_place is not null and length(new_place) > 200 then raise exception 'Use up to 200 characters for the place.'; end if;
  if (p_place_lat is null) <> (p_place_lng is null) or p_place_lat not between -90 and 90
    or p_place_lng not between -180 and 180 then raise exception 'Choose a place on the map.'; end if;
  if new_link is not null and (new_link !~ '^https://[^[:space:]]+$' or length(new_link) > 500) then
    raise exception 'Enter a link that starts with https://.'; end if;
  still_open := o.place_open and new_place is null and p_location_kind = 'in_person';
  if p_location_kind = 'in_person' and new_place is null and not still_open then raise exception 'Enter a place for the event.'; end if;
  if p_location_kind = 'online' and new_link is null then raise exception 'Enter a link for the event.'; end if;
  if p_duration_minutes is not null and p_duration_minutes not between 15 and 1440 then
    raise exception 'Choose a length between 15 minutes and 24 hours.'; end if;
  if o.version <> p_version then raise exception 'This event was changed by someone else. Reload and try again.'; end if;
  if o.status = 'cancelled' then raise exception 'Choose an event that is not cancelled.'; end if;
  if o.status = 'confirmed' then
    if p_date is null or p_time is null then raise exception 'Choose a date and start time.'; end if;
    today := (now() at time zone o.time_zone)::date;
    if p_date < today - 1 and p_date <> o.local_date or p_date > today + 1827 then
      raise exception 'Choose dates from yesterday to five years ahead.'; end if;
    new_date := p_date; new_time := p_time; new_start := bubble_private.local_start(p_date, p_time, o.time_zone);
  elsif p_date is not null or p_time is not null then
    raise exception 'Choose a date by finalizing the poll.';
  else
    new_date := null; new_time := o.local_time; new_start := null;
  end if;
  if new_place is null then new_lat := null; new_lng := null;
  elsif new_place is not distinct from o.place and p_place_lat is null then new_lat := o.place_lat; new_lng := o.place_lng;
  else new_lat := p_place_lat; new_lng := p_place_lng;
  end if;
  begin
    update bubble_private.event_occurrences set title = new_title, note = new_note, location_kind = p_location_kind,
      place = new_place, place_lat = new_lat, place_lng = new_lng, link = new_link, place_open = still_open,
      local_date = new_date, local_time = new_time, starts_at = new_start, duration_minutes = p_duration_minutes,
      version = version + 1, edited_at = now() where id = p_event;
  exception when unique_violation then
    raise exception 'Choose a different date: another gathering in this series is on that day.';
  end;
  if o.place_open and not still_open then
    update bubble_private.polls set closed_at = clock_timestamp() where occurrence_id = p_event and kind = 'place' and closed_at is null;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;
