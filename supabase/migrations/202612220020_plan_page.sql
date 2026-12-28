begin;

-- The plan page. A plan now has
--   * a conversation: creating one also posts it to the bubble as a post of kind 'plan', so its replies, reactions and
--     reply notifications are the ones every post already has;
--   * polls: several dates (as before) and now several places, each closing at a deadline the host chooses. Nobody
--     can vote after the deadline; the host (or a bubble admin) decides at any time, which is also how ties and
--     polls nobody finished are settled;
--   * a reminder the host chooses (2 hours before by default; none is allowed);
--   * a cover picture (an uploaded or generated image that is not one of the plan's pictures).
-- Repeating plans stay in the database but the app no longer offers them.

alter table bubble_private.posts drop constraint posts_kind_check;
alter table bubble_private.posts add constraint posts_kind_check check (kind in ('update', 'major_update', 'activity', 'plan'));

alter table bubble_private.event_occurrences
  add column post_id uuid unique references bubble_private.posts on delete set null,
  add column reminder_minutes integer check (reminder_minutes between 5 and 10080),
  -- True while the place is still being voted on; the plan has no place yet.
  add column place_open boolean not null default false,
  add column cover_media_id uuid references bubble_private.media_objects on delete set null;
-- Every plan made before this keeps getting a reminder; they now get the new default.
update bubble_private.event_occurrences set reminder_minutes = 120;

alter table bubble_private.event_occurrences drop constraint event_occurrences_check;
alter table bubble_private.event_occurrences add constraint event_occurrences_location_check check (
  (location_kind = 'in_person' and (place is not null or place_open)) or (location_kind = 'online' and link is not null));
alter table bubble_private.event_occurrences add constraint event_occurrences_place_open_check check (not place_open or place is null);

alter table bubble_private.polls drop constraint polls_kind_check;
alter table bubble_private.polls add constraint polls_kind_check check (kind in ('date', 'place', 'choice'));
-- Votes close at this time; null means never (polls from before deadlines existed).
alter table bubble_private.polls add column closes_at timestamptz;
alter table bubble_private.poll_options drop constraint poll_options_check1;
alter table bubble_private.poll_options add constraint poll_options_label_kind_check check ((kind in ('choice', 'place')) = (label is not null));

-- Media ----------------------------------------------------------------------------------------------------

-- A generated cover suggestion is made for one person, who can preview it before choosing.
alter table bubble_private.media_objects add column suggestion boolean not null default false;

-- As before (bubble files for current members, message files for the two people in the thread), plus: a plan's
-- cover is read by the bubble's members, and an unchosen suggestion only by whoever it was made for.
create or replace function bubble_media.can_read(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m
    left join bubble_private.attachments a on a.media_id = m.id
    left join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.state = 'ready' and (
      (m.bubble_id is not null and b.status = 'active' and bubble_private.is_active_member(m.bubble_id, auth.uid())
        and (a.media_id is not null
          or exists (select from bubble_private.event_occurrences e where e.cover_media_id = m.id)
          or (m.suggestion and m.owner_id = auth.uid())))
      or (a.message_id is not null and exists (select from bubble_private.messages x
          join bubble_private.dm_threads t on t.id = x.thread_id
          where x.id = a.message_id and auth.uid() in (t.user_a, t.user_b)))));
$$;

create or replace function public.stale_media(p_limit integer default 100) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'path', t.object_key)), '[]'::jsonb)
  from (select m.id, m.object_key from bubble_private.media_objects m
    where not exists (select from bubble_private.attachments a where a.media_id = m.id)
      and not exists (select from bubble_private.event_occurrences e where e.cover_media_id = m.id)
      and (m.released_at is not null or m.created_at < clock_timestamp() - interval '24 hours')
    order by m.created_at limit least(greatest(p_limit, 1), 500)) t;
$$;

create or replace function public.forget_media(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from bubble_private.media_objects m where m.id = any(p_ids)
    and not exists (select from bubble_private.attachments a where a.media_id = m.id)
    and not exists (select from bubble_private.event_occurrences e where e.cover_media_id = m.id);
$$;

-- For the Edge Function that generates covers: records an image it has already stored, as a finished upload
-- owned by the person it was made for. Service role only, like the other upload functions.
create function public.create_generated_media(p_user uuid, p_bubble uuid, p_content_type text, p_byte_size bigint,
  p_width integer, p_height integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare media record;
begin
  if p_content_type not in ('image/jpeg', 'image/png', 'image/webp') then raise exception 'Unsupported image.'; end if;
  if not bubble_private.is_active_member(p_bubble, p_user) then raise exception 'Bubble not found.'; end if;
  insert into bubble_private.media_objects (bubble_id, owner_id, content_type, byte_size, width, height, state, suggestion)
    values (p_bubble, p_user, p_content_type, p_byte_size, p_width, p_height, 'ready', true) returning * into media;
  return jsonb_build_object('mediaId', media.id, 'path', media.object_key);
end $$;

-- JSON --------------------------------------------------------------------------------------------------

create or replace function bubble_private.event_json(p_event uuid, p_viewer uuid, p_detail boolean default true) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'bubbleId', o.bubble_id, 'title', o.title, 'status', o.status,
    'startsAt', o.starts_at, 'timeZone', o.time_zone, 'localDate', o.local_date, 'localTime', to_char(o.local_time, 'HH24:MI'),
    'durationMinutes', o.duration_minutes, 'locationKind', o.location_kind, 'place', o.place, 'placeOpen', o.place_open,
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

-- A plan's post carries a summary of the plan, so the bubble's conversation can show it as a card.
create or replace function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer),
    'activity', case when a.post_id is not null then
      jsonb_build_object('type', a.activity_type, 'title', a.title, 'verdict', rc.verdict) end,
    'plan', case when p.kind = 'plan' then
      (select bubble_private.event_json(o.id, p_viewer, false) from bubble_private.event_occurrences o where o.post_id = p.id) end,
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'path', m.object_key,
        'contentType', m.content_type, 'byteSize', m.byte_size, 'durationMs', m.duration_ms,
        'width', m.width, 'height', m.height) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
      where t.post_id = p.id), '[]'::jsonb))
  from bubble_private.posts p
  join bubble_private.profiles pr on pr.user_id = p.author_id
  left join bubble_private.activities a on a.post_id = p.id
  left join bubble_private.recommendations rc on rc.post_id = p.id
  where p.id = p_post;
$$;

-- Plan posts are not counted a second time ----------------------------------------------------------------
-- The plan itself already counts as new and as a bubble's latest activity; its post must not add a second one.

create or replace function bubble_private.catch_up_items(p_user uuid)
returns table (kind text, id uuid, at timestamptz, bubble_id uuid, bubble_name text, actor_id uuid, actor_name text,
  post_kind text, title text, activity_type text)
language sql stable security definer set search_path = '' as $$
  select 'post', p.id, p.created_at, p.bubble_id, b.name, p.author_id, pr.display_name, p.kind, a.title, a.activity_type
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.posts p on p.bubble_id = m.bubble_id and p.created_at >= m.joined_at
    join bubble_private.profiles pr on pr.user_id = p.author_id
    left join bubble_private.activities a on a.post_id = p.id
    where m.user_id = p_user and m.status = 'active' and p.author_id <> p_user and p.kind <> 'plan'
      and not bubble_private.is_blocked(p_user, p.author_id)
  union all
  select 'event', e.id, e.created_at, e.bubble_id, b.name, e.organizer_id, pr.display_name, e.status, e.title, null
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.event_occurrences e on e.bubble_id = m.bubble_id and e.created_at >= m.joined_at
    join bubble_private.profiles pr on pr.user_id = e.organizer_id
    where m.user_id = p_user and m.status = 'active' and e.organizer_id <> p_user
      and e.status <> 'cancelled' and (e.series_id is null or e.number = 1)
      and not bubble_private.is_blocked(p_user, e.organizer_id);
$$;

create or replace function bubble_private.catch_up_posts(p_user uuid)
returns table (id uuid, bubble_id uuid, author_id uuid, crosspost_id uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.bubble_id, p.author_id, p.crosspost_id, p.created_at
    from bubble_private.members m
    join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
    join bubble_private.posts p on p.bubble_id = m.bubble_id and p.created_at >= m.joined_at
    where m.user_id = p_user and m.status = 'active' and p.kind <> 'plan' and not bubble_private.is_blocked(p_user, p.author_id);
$$;

create or replace function public.list_bubble_activity() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  return coalesce((
    with mine as (
      select m.bubble_id from bubble_private.members m
      join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
      where m.user_id = uid and m.status = 'active'),
    fresh as (
      select i.bubble_id, count(*)::integer n
      from bubble_private.catch_up_items(uid) i
      left join bubble_private.bubble_seen s on s.user_id = uid and s.bubble_id = i.bubble_id
      where s.seen_at is null or i.at > s.seen_at
      group by i.bubble_id)
    select jsonb_agg(jsonb_build_object(
      'bubbleId', mine.bubble_id,
      'unread', coalesce(fresh.n, 0),
      'last', case when l.at is null then null else jsonb_build_object(
        'at', l.at, 'kind', l.kind, 'postKind', l.post_kind, 'text', l.preview,
        'mine', l.actor_id = uid, 'actor', jsonb_build_object('userId', l.actor_id, 'displayName', pr.display_name)) end))
    from mine
    left join fresh on fresh.bubble_id = mine.bubble_id
    left join lateral (
      select * from (
        select 'post' kind, p.id, p.created_at at, p.author_id actor_id, p.kind post_kind,
          left(case when p.kind = 'activity' then a.title else regexp_replace(p.body, '\s+', ' ', 'g') end, 140) preview
        from bubble_private.posts p left join bubble_private.activities a on a.post_id = p.id
        where p.bubble_id = mine.bubble_id and p.kind <> 'plan' and not bubble_private.is_blocked(uid, p.author_id)
        union all
        select 'event', e.id, e.created_at, e.organizer_id, null, left(e.title, 140)
        from bubble_private.event_occurrences e
        where e.bubble_id = mine.bubble_id and e.status <> 'cancelled' and (e.series_id is null or e.number = 1)
          and not bubble_private.is_blocked(uid, e.organizer_id)) x
      order by x.at desc, x.id desc limit 1) l on true
    left join bubble_private.profiles pr on pr.user_id = l.actor_id), '[]'::jsonb);
end $$;

-- Creating a plan ------------------------------------------------------------------------------------------

-- One date and one place make a confirmed plan. Two or more dates and/or two or more places (up to 10 each) make
-- polls that close at p_poll_closes, which must be before the plan starts (before its earliest date, for dates).
-- A single date with several places is confirmed and only the place is open. p_description is what the host wrote
-- about the plan; it becomes the plan's post in the bubble. p_reminder is minutes before the start (null: none).
-- p_repeat is still accepted (one date only, no polls, no post) but the app does not offer it.
drop function public.create_event(uuid, text, text, text, time, date[], uuid, text, text, text, integer, text, integer, text[]);
create function public.create_event(p_bubble uuid, p_title text, p_location_kind text, p_time_zone text, p_time time,
  p_dates date[], p_request uuid, p_note text default '', p_place text default null, p_link text default null,
  p_duration_minutes integer default null, p_repeat text default null, p_count integer default null,
  p_choices text[] default '{}', p_places text[] default '{}', p_poll_closes timestamptz default null,
  p_reminder integer default 120, p_cover uuid default null, p_description text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claim record; output jsonb; first_id uuid; new_series uuid; ids uuid[]; new_post uuid;
  new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_description text := btrim(coalesce(p_description, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  dates date[]; choices text[]; places text[]; today date; polling boolean; first_start timestamptz;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for the title.'; end if;
  if length(new_note) > 1000 then raise exception 'Use up to 1000 characters for the note.'; end if;
  if length(new_description) > 2000 then raise exception 'Use up to 2000 characters for the description.'; end if;
  if p_location_kind is null or p_location_kind not in ('in_person', 'online') then
    raise exception 'Choose in person or online.'; end if;
  if new_place is not null and length(new_place) > 200 then raise exception 'Use up to 200 characters for the place.'; end if;
  if new_link is not null and (new_link !~ '^https://[^[:space:]]+$' or length(new_link) > 500) then
    raise exception 'Enter a link that starts with https://.'; end if;
  select coalesce(array_agg(c order by n), '{}') into places
    from (select btrim(x) c, n from unnest(coalesce(p_places, '{}')) with ordinality t(x, n) where btrim(x) <> '') y;
  if exists (select from unnest(places) c where length(c) > 200) then
    raise exception 'Use up to 200 characters for the place.'; end if;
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
  if p_reminder is not null and p_reminder not between 5 and 10080 then
    raise exception 'Choose when to remind people.'; end if;
  select coalesce(array_agg(d order by d), '{}') into dates from (select distinct unnest(p_dates) d) x;
  if coalesce(array_length(p_dates, 1), 0) = 0 then raise exception 'Choose a date.'; end if;
  if array_length(dates, 1) <> array_length(p_dates, 1) then raise exception 'Choose different dates.'; end if;
  if array_length(dates, 1) > 10 then raise exception 'Choose up to 10 dates.'; end if;
  today := (now() at time zone p_time_zone)::date;
  if dates[1] < today - 1 or dates[array_length(dates, 1)] > today + 1827 then
    raise exception 'Choose dates from yesterday to five years ahead.'; end if;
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
  first_start := bubble_private.local_start(dates[1], p_time, p_time_zone);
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
      'duration', p_duration_minutes, 'repeat', p_repeat, 'count', p_count, 'choices', to_jsonb(choices),
      'places', to_jsonb(places), 'closes', p_poll_closes, 'reminder', p_reminder, 'cover', p_cover,
      'description', new_description));
  if claim.replay then return claim.stored; end if;

  if p_repeat is not null then
    insert into bubble_private.event_series (bubble_id, organizer_id, frequency, occurrence_count, time_zone, local_time, anchor_date)
      values (p_bubble, auth.uid(), p_repeat, p_count, p_time_zone, p_time, dates[1]) returning id into new_series;
    with made as (
      insert into bubble_private.event_occurrences (bubble_id, series_id, number, organizer_id, title, note, location_kind,
          place, link, time_zone, local_time, local_date, starts_at, duration_minutes, status, reminder_minutes, cover_media_id)
        select p_bubble, new_series, (i + 1)::smallint, auth.uid(), new_title, new_note, p_location_kind, new_place, new_link,
          p_time_zone, p_time, bubble_private.series_date(dates[1], p_repeat, i),
          bubble_private.local_start(bubble_private.series_date(dates[1], p_repeat, i), p_time, p_time_zone),
          p_duration_minutes, 'confirmed', p_reminder, case when i = 0 then p_cover end
        from generate_series(0, p_count - 1) i returning id)
    select array_agg(id) into ids from made;
    select id into first_id from bubble_private.event_occurrences where series_id = new_series and number = 1;
  elsif array_length(dates, 1) = 1 then
    insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, note, location_kind, place, link,
        time_zone, local_time, local_date, starts_at, duration_minutes, status, place_open, reminder_minutes, cover_media_id)
      values (p_bubble, auth.uid(), new_title, new_note, p_location_kind, new_place, new_link, p_time_zone, p_time,
        dates[1], first_start, p_duration_minutes, 'confirmed', coalesce(array_length(places, 1), 0) > 0, p_reminder, p_cover)
      returning id into first_id;
    ids := array[first_id];
  else
    insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, note, location_kind, place, link,
        time_zone, local_time, duration_minutes, status, place_open, reminder_minutes, cover_media_id)
      values (p_bubble, auth.uid(), new_title, new_note, p_location_kind, new_place, new_link, p_time_zone, p_time,
        p_duration_minutes, 'proposed', coalesce(array_length(places, 1), 0) > 0, p_reminder, p_cover)
      returning id into first_id;
    ids := array[first_id];
    with poll as (insert into bubble_private.polls (occurrence_id, kind, closes_at) values (first_id, 'date', p_poll_closes) returning id)
    insert into bubble_private.poll_options (poll_id, kind, starts_at, position)
      select poll.id, 'date', bubble_private.local_start(d.day, p_time, p_time_zone), (d.n - 1)::smallint
      from poll cross join unnest(dates) with ordinality d(day, n);
  end if;

  if coalesce(array_length(places, 1), 0) > 0 then
    with poll as (insert into bubble_private.polls (occurrence_id, kind, closes_at) values (first_id, 'place', p_poll_closes) returning id)
    insert into bubble_private.poll_options (poll_id, kind, label, position)
      select poll.id, 'place', c.label, (c.n - 1)::smallint from poll cross join unnest(places) with ordinality c(label, n);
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

-- Voting ---------------------------------------------------------------------------------------------------

create or replace function public.vote(p_option uuid, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare option record; o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  select po.id, po.poll_id, po.kind, pl.occurrence_id, pl.closed_at, pl.closes_at into option
    from bubble_private.poll_options po join bubble_private.polls pl on pl.id = po.poll_id where po.id = p_option;
  if option.id is null then raise exception 'Option not found.'; end if;
  perform bubble_private.event_for(option.occurrence_id);
  select * into o from bubble_private.event_occurrences where id = option.occurrence_id for update;
  if o.status = 'cancelled' or option.closed_at is not null
    or o.starts_at + make_interval(mins => coalesce(o.duration_minutes, 0)) < now() then
    raise exception 'Choose an open poll.'; end if;
  if option.closes_at is not null and option.closes_at <= now() then
    raise exception 'Choose an open poll: voting has closed and the host decides.'; end if;
  if coalesce(p_on, true) then
    if option.kind = 'choice' then
      delete from bubble_private.votes where poll_id = option.poll_id and user_id = auth.uid();
    end if;
    insert into bubble_private.votes (option_id, poll_id, kind, user_id) values (option.id, option.poll_id, option.kind, auth.uid())
      on conflict do nothing;
  else
    delete from bubble_private.votes where option_id = option.id and user_id = auth.uid();
  end if;
  return bubble_private.event_json(o.id, auth.uid());
end $$;

-- The host (or a bubble admin) picks the winner of the date poll, or of the place poll, whether or not voting has
-- closed and whatever the votes say. A date makes a proposed plan confirmed; a place fills in where it is.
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
  select po.id, po.kind, po.label, po.starts_at, po.poll_id into picked from bubble_private.poll_options po
    join bubble_private.polls pl on pl.id = po.poll_id
    where po.id = p_option and pl.occurrence_id = p_event and pl.kind in ('date', 'place') and pl.closed_at is null;
  if picked.id is null then raise exception 'Choose one of the options that is still open.'; end if;
  update bubble_private.poll_options set chosen = true where id = picked.id;
  update bubble_private.polls set closed_at = clock_timestamp() where id = picked.poll_id;
  if picked.kind = 'date' then
    update bubble_private.event_occurrences set status = 'confirmed', starts_at = picked.starts_at,
      local_date = (picked.starts_at at time zone o.time_zone)::date, version = version + 1, edited_at = now() where id = p_event;
  else
    update bubble_private.event_occurrences set place = picked.label, place_open = false, version = version + 1,
      edited_at = now() where id = p_event;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Editing -------------------------------------------------------------------------------------------------

-- As before, except that a plan whose place is still being voted on may stay without one. Giving it a place (or
-- making it online) settles the place poll.
create or replace function public.edit_event(p_event uuid, p_title text, p_note text, p_location_kind text, p_place text, p_link text,
  p_date date, p_time time, p_duration_minutes integer, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  new_date date; new_time time; new_start timestamptz; today date; still_open boolean;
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
  begin
    update bubble_private.event_occurrences set title = new_title, note = new_note, location_kind = p_location_kind,
      place = new_place, link = new_link, place_open = still_open, local_date = new_date, local_time = new_time,
      starts_at = new_start, duration_minutes = p_duration_minutes, version = version + 1, edited_at = now() where id = p_event;
  exception when unique_violation then
    raise exception 'Choose a different date: another gathering in this series is on that day.';
  end;
  if o.place_open and not still_open then
    update bubble_private.polls set closed_at = clock_timestamp() where occurrence_id = p_event and kind = 'place' and closed_at is null;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Reminders ------------------------------------------------------------------------------------------------

-- Each plan reminds people at the time its host chose (none if they chose none), once, to members who have not
-- answered No. As before, a plan made after its reminder time gets none, and the key includes the start time so a
-- rescheduled plan reminds again. The notification's detail is the minutes before the start, like '120m'.
create or replace function bubble_private.enqueue_event_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare e record; m uuid; made integer := 0;
begin
  for e in select o.id, o.bubble_id, o.starts_at, o.reminder_minutes
      from bubble_private.event_occurrences o
      join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
      where o.status = 'confirmed' and o.reminder_minutes is not null and o.starts_at > now()
        and o.starts_at - make_interval(mins => o.reminder_minutes) <= now()
        and o.created_at < o.starts_at - make_interval(mins => o.reminder_minutes) loop
    for m in select mb.user_id from bubble_private.members mb
        where mb.bubble_id = e.bubble_id and mb.status = 'active'
          and not exists (select from bubble_private.rsvps r
            where r.occurrence_id = e.id and r.user_id = mb.user_id and r.response = 'no') loop
      perform bubble_private.notify(m, 'reminder',
        'reminder:' || e.id || ':' || e.reminder_minutes || 'm:' || extract(epoch from e.starts_at)::bigint,
        null, false, e.bubble_id, null, null, null, e.id, null, null, e.reminder_minutes || 'm');
      made := made + 1;
    end loop;
  end loop;
  return made;
end $$;

create or replace function public.claim_push_jobs(p_limit integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j record; n bubble_private.notifications; tokens text[]; result jsonb := '[]'::jsonb;
begin
  for j in
    with due as (select id from bubble_private.push_jobs
        where status = 'pending' and run_at <= now() order by run_at, id
        limit least(greatest(coalesce(p_limit, 20), 1), 100) for update skip locked)
    update bubble_private.push_jobs p set attempts = p.attempts + 1, run_at = now() + interval '2 minutes'
      from due where p.id = due.id returning p.*
  loop
    select * into n from bubble_private.notifications where id = j.notification_id;
    select coalesce(array_agg(d.token), '{}') into tokens from bubble_private.device_tokens d where d.user_id = j.user_id;
    if n.id is null or n.read_at is not null or not bubble_private.notification_visible(n) or cardinality(tokens) = 0
        or bubble_private.is_muted(j.user_id, n.bubble_id) then
      update bubble_private.push_jobs set status = 'dead', last_error = 'cancelled' where id = j.id;
      continue;
    end if;
    result := result || jsonb_build_object('jobId', j.id, 'tokens', to_jsonb(tokens), 'title', 'Bubble',
      'body', case n.kind
        when 'invitation' then 'You have a new invitation.'
        when 'message' then 'You have a new message.'
        when 'reply' then 'Someone replied to you.'
        when 'reaction' then 'Someone reacted to you.'
        when 'member_joined' then 'Someone new joined your bubble.'
        when 'event_created' then 'A new plan was made.'
        else case n.detail
          when '1h' then 'A plan starts within the hour.'
          when '24h' then 'A plan is coming up tomorrow.'
          else 'A plan is coming up soon.' end
      end,
      'data', jsonb_build_object('kind', n.kind, 'notificationId', n.id));
  end loop;
  return result;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.create_event(uuid, text, text, text, time, date[], uuid, text, text, text, integer, text, integer, text[], text[],
    timestamptz, integer, uuid, text),
  public.create_generated_media(uuid, uuid, text, bigint, integer, integer)
  from public, anon, authenticated;
grant execute on function
  public.create_event(uuid, text, text, text, time, date[], uuid, text, text, text, integer, text, integer, text[], text[],
    timestamptz, integer, uuid, text)
  to authenticated;
grant execute on function public.create_generated_media(uuid, uuid, text, bigint, integer, integer) to service_role;
commit;
