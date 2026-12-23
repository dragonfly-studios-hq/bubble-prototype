begin;

-- Events (gatherings). An occurrence is one gathering with its own RSVPs, votes and pictures. A weekly or monthly
-- series is a rule (local time, time zone, frequency) plus the occurrences generated from it, so cancelling or
-- editing one never touches the others. A gathering created with several dates starts as "proposed" with a date
-- poll and becomes "confirmed" only when the organizer picks one.

create table bubble_private.event_series (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  organizer_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  frequency text not null check (frequency in ('daily', 'weekly', 'fortnightly', 'monthly')),
  occurrence_count smallint not null check (occurrence_count between 2 and 52),
  time_zone text not null,
  local_time time not null,
  anchor_date date not null,
  created_at timestamptz not null default clock_timestamp()
);

create table bubble_private.event_occurrences (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  series_id uuid references bubble_private.event_series on delete cascade,
  number smallint check (number between 1 and 52),
  organizer_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  note text not null default '' check (length(note) <= 1000),
  location_kind text not null check (location_kind in ('in_person', 'online')),
  place text check (length(btrim(place)) between 1 and 200),
  link text check (link ~ '^https://[^[:space:]]+$' and length(link) <= 500),
  time_zone text not null,
  local_time time not null,
  -- The local date and the instant are both null until a proposed gathering is confirmed.
  local_date date,
  starts_at timestamptz,
  duration_minutes integer check (duration_minutes between 15 and 1440),
  status text not null check (status in ('proposed', 'confirmed', 'cancelled')),
  version integer not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz,
  cancelled_at timestamptz,
  check ((location_kind = 'in_person' and place is not null) or (location_kind = 'online' and link is not null)),
  check (status <> 'confirmed' or starts_at is not null),
  check (status <> 'proposed' or starts_at is null),
  check ((starts_at is null) = (local_date is null)),
  check ((series_id is null) = (number is null))
);
-- One gathering per series per day, so a retried or concurrent generation can't duplicate one.
create unique index on bubble_private.event_occurrences (series_id, local_date) where series_id is not null;
create index on bubble_private.event_occurrences (bubble_id, starts_at);
create index on bubble_private.event_occurrences (bubble_id, created_at desc) where status = 'proposed';

create table bubble_private.rsvps (
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  response text not null check (response in ('yes', 'no', 'maybe')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (occurrence_id, user_id)
);

-- A gathering has at most one date poll (while proposed) and one choice poll (dinner, route, …).
create table bubble_private.polls (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  kind text not null check (kind in ('date', 'choice')),
  closed_at timestamptz,
  unique (occurrence_id, kind),
  unique (id, kind)
);

create table bubble_private.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null,
  kind text not null,
  label text check (length(btrim(label)) between 1 and 80),
  starts_at timestamptz,
  position smallint not null check (position between 0 and 9),
  chosen boolean not null default false,
  foreign key (poll_id, kind) references bubble_private.polls (id, kind) on delete cascade,
  check ((kind = 'date') = (starts_at is not null)),
  check ((kind = 'choice') = (label is not null)),
  unique (id, poll_id, kind),
  unique (poll_id, position)
);
create unique index on bubble_private.poll_options (poll_id, starts_at) where starts_at is not null;
create unique index on bubble_private.poll_options (poll_id, lower(label)) where label is not null;
create unique index on bubble_private.poll_options (poll_id) where chosen;

-- A vote is bound to an option of its own poll. Choice polls allow one vote per member; date polls are
-- availability, so a member may back several dates.
create table bubble_private.votes (
  option_id uuid not null,
  poll_id uuid not null,
  kind text not null,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (option_id, user_id),
  foreign key (option_id, poll_id, kind) references bubble_private.poll_options (id, poll_id, kind) on delete cascade
);
create unique index on bubble_private.votes (poll_id, user_id) where kind = 'choice';

-- Pictures on a gathering: attachments gain a second parent. Posts keep their limit of 4 in create_post;
-- a gathering holds up to 20 because many people add to it.
alter table bubble_private.attachments alter column post_id drop not null;
alter table bubble_private.attachments add column occurrence_id uuid references bubble_private.event_occurrences on delete cascade;
alter table bubble_private.attachments add constraint attachments_one_parent check (num_nonnulls(post_id, occurrence_id) = 1);
alter table bubble_private.attachments drop constraint attachments_position_check;
alter table bubble_private.attachments add constraint attachments_position_check check (position between 0 and 19);
alter table bubble_private.attachments add constraint attachments_occurrence_position_key unique (occurrence_id, position);

alter table bubble_private.event_series enable row level security;
alter table bubble_private.event_occurrences enable row level security;
alter table bubble_private.rsvps enable row level security;
alter table bubble_private.polls enable row level security;
alter table bubble_private.poll_options enable row level security;
alter table bubble_private.votes enable row level security;
revoke all on bubble_private.event_series, bubble_private.event_occurrences, bubble_private.rsvps,
  bubble_private.polls, bubble_private.poll_options, bubble_private.votes from public, anon, authenticated;

-- Helpers (not exposed) ---------------------------------------------------------------------------------

-- Events are visible only to current members of an active bubble, so a removed member's saved link finds nothing.
create function bubble_private.event_for(p_event uuid) returns bubble_private.event_occurrences
language plpgsql stable set search_path = '' as $$
declare found_event bubble_private.event_occurrences;
begin
  select e.* into found_event from bubble_private.event_occurrences e
    where e.id = p_event and exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.bubble_id = e.bubble_id and m.user_id = auth.uid() and m.status = 'active' and b.status = 'active');
  if found_event.id is null then raise exception 'Event not found.'; end if;
  return found_event;
end $$;

create function bubble_private.require_event_manager(p_event bubble_private.event_occurrences) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_event.organizer_id <> auth.uid() and not bubble_private.is_admin(p_event.bubble_id, auth.uid()) then
    raise exception 'Only the organizer or a bubble admin can change an event.'; end if;
end $$;

-- The n-th (from 0) date of a series, always computed from the original day so a monthly event on the 31st
-- clamps to the end of a short month and then returns to the 31st.
create function bubble_private.series_date(p_anchor date, p_frequency text, p_n integer) returns date
language sql immutable set search_path = '' as $$
  select case p_frequency
    when 'daily' then p_anchor + p_n
    when 'weekly' then p_anchor + 7 * p_n
    when 'fortnightly' then p_anchor + 14 * p_n
    else (p_anchor + make_interval(months => p_n))::date end;
$$;

-- Local wall-clock time in a zone to an instant. Computing each occurrence from its own local time (not by
-- adding 7 days to a UTC instant) keeps a 6 pm gathering at 6 pm across daylight-saving changes.
create function bubble_private.local_start(p_date date, p_time time, p_zone text) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_date + p_time) at time zone p_zone;
$$;

create function bubble_private.event_json(p_event uuid, p_viewer uuid, p_detail boolean default true) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'bubbleId', o.bubble_id, 'title', o.title, 'status', o.status,
    'startsAt', o.starts_at, 'timeZone', o.time_zone, 'localDate', o.local_date, 'localTime', to_char(o.local_time, 'HH24:MI'),
    'durationMinutes', o.duration_minutes, 'locationKind', o.location_kind, 'place', o.place,
    'organizerId', o.organizer_id, 'organizerName', pr.display_name,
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
    'responses', (select coalesce(jsonb_agg(jsonb_build_object('userId', r.user_id, 'name', rp.display_name,
        'response', r.response) order by rp.display_name, r.user_id), '[]'::jsonb)
      from bubble_private.rsvps r join bubble_private.profiles rp on rp.user_id = r.user_id
      join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = r.user_id and m.status = 'active'
      where r.occurrence_id = o.id),
    'polls', (select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'kind', pl.kind, 'closed', pl.closed_at is not null,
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

-- Client RPCs --------------------------------------------------------------------------------------------

-- One date creates a confirmed gathering; 2–10 dates create a proposed one with a date poll (organizer picks
-- later); p_repeat with one date creates p_count gatherings from the same local time. p_choices (2–10 options,
-- or none) adds a poll to every gathering, each with its own votes. Returns the first gathering.
create function public.create_event(p_bubble uuid, p_title text, p_location_kind text, p_time_zone text, p_time time,
  p_dates date[], p_request uuid, p_note text default '', p_place text default null, p_link text default null,
  p_duration_minutes integer default null, p_repeat text default null, p_count integer default null,
  p_choices text[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  claim record; output jsonb; first_id uuid; new_series uuid; ids uuid[];
  new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  dates date[]; choices text[]; today date;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for the title.'; end if;
  if length(new_note) > 1000 then raise exception 'Use up to 1000 characters for the note.'; end if;
  if p_location_kind is null or p_location_kind not in ('in_person', 'online') then
    raise exception 'Choose in person or online.'; end if;
  if new_place is not null and length(new_place) > 200 then raise exception 'Use up to 200 characters for the place.'; end if;
  if new_link is not null and (new_link !~ '^https://[^[:space:]]+$' or length(new_link) > 500) then
    raise exception 'Enter a link that starts with https://.'; end if;
  if p_location_kind = 'in_person' and new_place is null then raise exception 'Enter a place for the event.'; end if;
  if p_location_kind = 'online' and new_link is null then raise exception 'Enter a link for the event.'; end if;
  if p_time_zone is null or not exists (select from pg_timezone_names where name = p_time_zone) then
    raise exception 'Choose a time zone.'; end if;
  if p_time is null then raise exception 'Choose a start time.'; end if;
  if p_duration_minutes is not null and p_duration_minutes not between 15 and 1440 then
    raise exception 'Choose a length between 15 minutes and 24 hours.'; end if;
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
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_event', p_request,
    jsonb_build_object('bubble', p_bubble, 'title', new_title, 'note', new_note, 'kind', p_location_kind,
      'place', new_place, 'link', new_link, 'zone', p_time_zone, 'time', p_time, 'dates', to_jsonb(dates),
      'duration', p_duration_minutes, 'repeat', p_repeat, 'count', p_count, 'choices', to_jsonb(choices)));
  if claim.replay then return claim.stored; end if;

  if p_repeat is not null then
    insert into bubble_private.event_series (bubble_id, organizer_id, frequency, occurrence_count, time_zone, local_time, anchor_date)
      values (p_bubble, auth.uid(), p_repeat, p_count, p_time_zone, p_time, dates[1]) returning id into new_series;
    with made as (
      insert into bubble_private.event_occurrences (bubble_id, series_id, number, organizer_id, title, note, location_kind,
          place, link, time_zone, local_time, local_date, starts_at, duration_minutes, status)
        select p_bubble, new_series, (i + 1)::smallint, auth.uid(), new_title, new_note, p_location_kind, new_place, new_link,
          p_time_zone, p_time, bubble_private.series_date(dates[1], p_repeat, i),
          bubble_private.local_start(bubble_private.series_date(dates[1], p_repeat, i), p_time, p_time_zone),
          p_duration_minutes, 'confirmed'
        from generate_series(0, p_count - 1) i returning id)
    select array_agg(id) into ids from made;
    select id into first_id from bubble_private.event_occurrences where series_id = new_series and number = 1;
  elsif array_length(dates, 1) = 1 then
    insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, note, location_kind, place, link,
        time_zone, local_time, local_date, starts_at, duration_minutes, status)
      values (p_bubble, auth.uid(), new_title, new_note, p_location_kind, new_place, new_link, p_time_zone, p_time,
        dates[1], bubble_private.local_start(dates[1], p_time, p_time_zone), p_duration_minutes, 'confirmed')
      returning id into first_id;
    ids := array[first_id];
  else
    insert into bubble_private.event_occurrences (bubble_id, organizer_id, title, note, location_kind, place, link,
        time_zone, local_time, duration_minutes, status)
      values (p_bubble, auth.uid(), new_title, new_note, p_location_kind, new_place, new_link, p_time_zone, p_time,
        p_duration_minutes, 'proposed') returning id into first_id;
    ids := array[first_id];
    with poll as (insert into bubble_private.polls (occurrence_id, kind) values (first_id, 'date') returning id)
    insert into bubble_private.poll_options (poll_id, kind, starts_at, position)
      select poll.id, 'date', bubble_private.local_start(d.day, p_time, p_time_zone), (d.n - 1)::smallint
      from poll cross join unnest(dates) with ordinality d(day, n);
  end if;

  if coalesce(array_length(choices, 1), 0) > 0 then
    insert into bubble_private.polls (occurrence_id, kind) select id, 'choice' from unnest(ids) id;
    insert into bubble_private.poll_options (poll_id, kind, label, position)
      select pl.id, 'choice', c.label, (c.n - 1)::smallint from bubble_private.polls pl
      cross join unnest(choices) with ordinality c(label, n)
      where pl.occurrence_id = any(ids) and pl.kind = 'choice';
  end if;

  output := bubble_private.event_json(first_id, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_event' and request_id = p_request;
  return output;
end $$;

create function public.get_event(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Gatherings of one bubble. 'upcoming' is confirmed and not over yet, soonest first. 'proposed' is waiting for the
-- organizer to pick a date, newest first. 'past' is finished or cancelled, most recent first. The cursor is the
-- sort instant ('at') and id of the last item you received.
create function public.list_events(p_bubble uuid, p_scope text, p_after_at timestamptz default null,
  p_after_id uuid default null, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); dir integer; rows jsonb; more boolean; cursor_key numeric;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if p_scope is null or p_scope not in ('upcoming', 'proposed', 'past') then raise exception 'Choose upcoming, proposed or past.'; end if;
  if (p_after_at is null) <> (p_after_id is null) then raise exception 'Choose a complete cursor.'; end if;
  dir := case when p_scope = 'upcoming' then 1 else -1 end;
  cursor_key := extract(epoch from p_after_at) * dir;
  select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'id', x.id) order by x.k, x.id), '[]'::jsonb) into rows
    from (select e.id, coalesce(e.starts_at, e.created_at) at, extract(epoch from coalesce(e.starts_at, e.created_at)) * dir k
      from bubble_private.event_occurrences e
      where e.bubble_id = p_bubble and case p_scope
          when 'upcoming' then e.status = 'confirmed' and e.starts_at + make_interval(mins => coalesce(e.duration_minutes, 0)) >= now()
          when 'proposed' then e.status = 'proposed'
          else e.status = 'cancelled' and e.starts_at is not null
            or e.status = 'confirmed' and e.starts_at + make_interval(mins => coalesce(e.duration_minutes, 0)) < now() end
        and (p_after_at is null or (extract(epoch from coalesce(e.starts_at, e.created_at)) * dir, e.id) > (cursor_key, p_after_id))
      order by k, e.id limit lim + 1) x;
  more := jsonb_array_length(rows) > lim;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(bubble_private.event_json((r ->> 'id')::uuid, auth.uid(), false) order by o), '[]'::jsonb)
      from jsonb_array_elements(rows) with ordinality t(r, o) where o <= lim),
    'nextCursor', case when more then rows -> (lim - 1) end);
end $$;

-- Cancelled gatherings that never had a date appear nowhere: only those with a date are listed as past.

-- p_response null clears your answer. Only confirmed gatherings take RSVPs.
create function public.set_rsvp(p_event uuid, p_response text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  if p_response is not null and p_response not in ('yes', 'no', 'maybe') then raise exception 'Choose Yes, No or Maybe.'; end if;
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  if o.status <> 'confirmed' then raise exception 'Choose a confirmed event that is not cancelled.'; end if;
  if p_response is null then
    delete from bubble_private.rsvps where occurrence_id = p_event and user_id = auth.uid();
  else
    insert into bubble_private.rsvps (occurrence_id, user_id, response) values (p_event, auth.uid(), p_response)
      on conflict (occurrence_id, user_id) do update set response = excluded.response, updated_at = clock_timestamp();
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- A choice poll holds one vote per member (voting again moves it); a date poll lets a member back several dates.
-- p_on false withdraws. A date poll closes when the organizer finalizes; a cancelled gathering takes no votes.
create function public.vote(p_option uuid, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare option record; o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  select po.id, po.poll_id, po.kind, pl.occurrence_id, pl.closed_at into option
    from bubble_private.poll_options po join bubble_private.polls pl on pl.id = po.poll_id where po.id = p_option;
  if option.id is null then raise exception 'Option not found.'; end if;
  perform bubble_private.event_for(option.occurrence_id);
  select * into o from bubble_private.event_occurrences where id = option.occurrence_id for update;
  if o.status = 'cancelled' or option.closed_at is not null
    or o.starts_at + make_interval(mins => coalesce(o.duration_minutes, 0)) < now() then
    raise exception 'Choose an open poll.'; end if;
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

-- Picks the winning date of a proposed gathering. Voting on the date poll closes.
create function public.finalize_event(p_event uuid, p_option uuid, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; picked record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  perform bubble_private.require_event_manager(o);
  if o.version <> p_version then raise exception 'This event was changed by someone else. Reload and try again.'; end if;
  if o.status <> 'proposed' then raise exception 'Choose an event that still needs a date.'; end if;
  select po.id, po.starts_at, po.poll_id into picked from bubble_private.poll_options po
    join bubble_private.polls pl on pl.id = po.poll_id
    where po.id = p_option and pl.occurrence_id = p_event and pl.kind = 'date';
  if picked.id is null then raise exception 'Choose one of the proposed dates.'; end if;
  update bubble_private.poll_options set chosen = true where id = picked.id;
  update bubble_private.polls set closed_at = clock_timestamp() where id = picked.poll_id;
  update bubble_private.event_occurrences set status = 'confirmed', starts_at = picked.starts_at,
    local_date = (picked.starts_at at time zone o.time_zone)::date, version = version + 1, edited_at = now() where id = p_event;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Edits one gathering only; the rest of its series keeps its own details. A confirmed gathering needs its date and
-- time (they may change); a proposed one keeps its poll, so p_date and p_time must be null.
create function public.edit_event(p_event uuid, p_title text, p_note text, p_location_kind text, p_place text, p_link text,
  p_date date, p_time time, p_duration_minutes integer, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  new_date date; new_time time; new_start timestamptz; today date;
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
  if p_location_kind = 'in_person' and new_place is null then raise exception 'Enter a place for the event.'; end if;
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
      place = new_place, link = new_link, local_date = new_date, local_time = new_time, starts_at = new_start,
      duration_minutes = p_duration_minutes, version = version + 1, edited_at = now() where id = p_event;
  exception when unique_violation then
    raise exception 'Choose a different date: another gathering in this series is on that day.';
  end;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Cancels one gathering, or with p_following this one and every later one in its series. Cancelled gatherings leave
-- the upcoming list, take no RSVPs or votes, and stay readable in the past list.
create function public.cancel_event(p_event uuid, p_version integer, p_following boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  perform bubble_private.require_event_manager(o);
  if o.version <> p_version then raise exception 'This event was changed by someone else. Reload and try again.'; end if;
  if o.status = 'cancelled' then raise exception 'Choose an event that is not cancelled.'; end if;
  if coalesce(p_following, false) and o.series_id is null then raise exception 'Choose an event that repeats.'; end if;
  update bubble_private.event_occurrences set status = 'cancelled', cancelled_at = now(), version = version + 1
    where id = p_event or (coalesce(p_following, false) and series_id = o.series_id and number > o.number and status <> 'cancelled');
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Any member can add pictures to a gathering (up to 4 at a time, 20 in all). The files must be the caller's own
-- ready uploads for this bubble; a retry with the same request id returns the same result.
create function public.add_event_media(p_event uuid, p_media uuid[], p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences; claim record; output jsonb; media uuid[] := coalesce(p_media, '{}');
  media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0); used integer;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  if media_count = 0 then raise exception 'Choose at least one file.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files at a time.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  select * into claim from bubble_private.claim_request('add_event_media', p_request,
    jsonb_build_object('event', p_event, 'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;
  select count(*) into used from bubble_private.attachments where occurrence_id = p_event;
  if used + media_count > 20 then raise exception 'Use up to 20 pictures for a gathering.'; end if;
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

-- The uploader, the organizer or a bubble admin can take a picture off a gathering.
create function public.remove_event_media(p_media uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare found_row record; o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  select a.occurrence_id, m.owner_id into found_row from bubble_private.attachments a
    join bubble_private.media_objects m on m.id = a.media_id where a.media_id = p_media and a.occurrence_id is not null;
  if found_row.occurrence_id is null then raise exception 'Picture not found.'; end if;
  o := bubble_private.event_for(found_row.occurrence_id);
  if found_row.owner_id <> auth.uid() then perform bubble_private.require_event_manager(o); end if;
  delete from bubble_private.attachments where media_id = p_media;
  return bubble_private.event_json(o.id, auth.uid());
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.create_event(uuid, text, text, text, time, date[], uuid, text, text, text, integer, text, integer, text[]),
  public.get_event(uuid), public.list_events(uuid, text, timestamptz, uuid, integer), public.set_rsvp(uuid, text),
  public.vote(uuid, boolean), public.finalize_event(uuid, uuid, integer),
  public.edit_event(uuid, text, text, text, text, text, date, time, integer, integer),
  public.cancel_event(uuid, integer, boolean), public.add_event_media(uuid, uuid[], uuid), public.remove_event_media(uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_event(uuid, text, text, text, time, date[], uuid, text, text, text, integer, text, integer, text[]),
  public.get_event(uuid), public.list_events(uuid, text, timestamptz, uuid, integer), public.set_rsvp(uuid, text),
  public.vote(uuid, boolean), public.finalize_event(uuid, uuid, integer),
  public.edit_event(uuid, text, text, text, text, text, date, time, integer, integer),
  public.cancel_event(uuid, integer, boolean), public.add_event_media(uuid, uuid[], uuid), public.remove_event_media(uuid)
  to authenticated;
commit;
