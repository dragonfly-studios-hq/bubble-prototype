begin;

-- Editing a plan's dates and places the way they were made: every date and every place is an option, one of them is
-- the selected one (chosen), and the host can override the selection, add or remove options and send the poll again.
--
--   * edit_plan takes the whole list of dates (with their start times and lengths) and of places (with their map
--     coordinates), says which one is selected (null: nobody has decided, so the plan keeps being voted on), and
--     can reopen ("resend") the date poll and/or the place poll with a new deadline. Options that were already on the
--     plan are named by id, so their votes are kept; an option that is left out is deleted with its votes. One option
--     is no poll at all (and selected), two or more are a poll.
--   * Resending, or changing the plan's date or place, puts a note in the plan's replies and tells the bubble
--     ('event_updated' notification).
--   * A poll can be reopened with a winner still marked, so picking a winner clears the old mark first.

-- Notifications ---------------------------------------------------------------------------------------------

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated'));

create or replace function bubble_private.notification_visible(n bubble_private.notifications) returns boolean
language sql stable security definer set search_path = '' as $$
  select case n.kind
    when 'invitation' then exists (select from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id and b.status = 'active'
      join auth.users u on u.id = n.user_id
      where i.id = n.invitation_id and i.status = 'pending' and i.expires_at > now()
        and i.email = lower(btrim(u.email)) and u.email_confirmed_at is not null)
    when 'reply' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'reaction' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.reactions r
        where r.user_id = n.actor_id and (r.reply_id = n.reply_id or (n.reply_id is null and r.post_id = n.post_id)))
    when 'member_joined' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and bubble_private.is_active_member(n.bubble_id, n.actor_id)
    when 'event_created' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e where e.id = n.event_id and e.status <> 'cancelled')
    when 'event_updated' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e where e.id = n.event_id and e.status <> 'cancelled')
    when 'reminder' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e
        where e.id = n.event_id and e.status = 'confirmed' and e.starts_at > now())
      and not exists (select from bubble_private.rsvps r
        where r.occurrence_id = n.event_id and r.user_id = n.user_id and r.response = 'no')
    when 'message' then exists (select from bubble_private.dm_threads t
      where t.id = n.thread_id and n.user_id in (t.user_a, t.user_b))
    else false
  end;
$$;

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
        when 'event_updated' then case n.detail
          when 'poll' then 'Voting is open again on a plan.'
          else 'A plan was updated.' end
        else case n.detail
          when '1h' then 'A plan starts within the hour.'
          when '24h' then 'A plan is coming up tomorrow.'
          else 'A plan is coming up soon.' end
      end,
      'data', jsonb_build_object('kind', n.kind, 'notificationId', n.id));
  end loop;
  return result;
end $$;

-- Options ------------------------------------------------------------------------------------------------------

-- Options are renumbered when one is deleted or added in the middle, so the order only has to be right at the end.
alter table bubble_private.poll_options drop constraint poll_options_poll_id_position_key,
  add constraint poll_options_poll_id_position_key unique (poll_id, position) deferrable initially immediate;

-- Picking a winner again after the poll was reopened: only one option is marked at a time.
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
  update bubble_private.poll_options set chosen = false where poll_id = picked.poll_id and chosen and id <> picked.id;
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

-- 'Sat, Jan 3 at 6:00 PM', in the plan's own time zone.
create function bubble_private.plan_when(p_at timestamptz, p_zone text) returns text
language sql immutable set search_path = '' as $$
  select to_char(p_at at time zone p_zone, 'FMDy, FMMon FMDD "at" FMHH12:MI AM');
$$;

-- Editing ------------------------------------------------------------------------------------------------------

-- p_dates, p_times, p_durations and p_date_ids are one entry per date option, in the order to keep (an id is the
-- option that is already on the plan; null is a new one). p_date_selected is the 1-based position of the selected
-- date, or null while the plan is still being voted on (needs two or more dates). The places work the same way
-- (p_places, p_places_lat, p_places_lng, p_place_ids, p_place_selected). A repeating plan's gathering takes one date
-- and at most one place. With p_resend_dates or p_resend_places the poll is opened again until p_poll_closes.
create function public.edit_plan(p_event uuid, p_version integer, p_title text, p_note text, p_location_kind text,
  p_link text, p_dates date[], p_times time[], p_durations integer[], p_date_ids uuid[], p_date_selected integer,
  p_places text[], p_places_lat double precision[], p_places_lng double precision[], p_place_ids uuid[],
  p_place_selected integer, p_resend_dates boolean default false, p_resend_places boolean default false,
  p_poll_closes timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o bubble_private.event_occurrences;
  new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_link text := nullif(btrim(coalesce(p_link, '')), '');
  nd integer := coalesce(cardinality(p_dates), 0); np integer := coalesce(cardinality(p_places), 0);
  sel_date integer := p_date_selected; sel_place integer := p_place_selected;
  starts timestamptz[]; labels text[]; today date; i integer; kept integer;
  dpoll uuid; ppoll uuid; d_was_chosen uuid; p_was_chosen uuid; d_chosen uuid; p_chosen uuid;
  new_status text; new_starts timestamptz; new_local_date date; new_local_time time; new_duration integer;
  new_place text; new_lat double precision; new_lng double precision; new_open boolean;
  added_dates integer := 0; added_places integer := 0; date_changed boolean; place_changed boolean;
  resend boolean := coalesce(p_resend_dates, false) or coalesce(p_resend_places, false);
  note_text text := ''; first_start timestamptz; target uuid; detail text;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  perform bubble_private.require_event_manager(o);
  if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for the title.'; end if;
  if length(new_note) > 1000 then raise exception 'Use up to 1000 characters for the note.'; end if;
  if p_location_kind is null or p_location_kind not in ('in_person', 'online') then
    raise exception 'Choose in person or online.'; end if;
  if new_link is not null and (new_link !~ '^https://[^[:space:]]+$' or length(new_link) > 500) then
    raise exception 'Enter a link that starts with https://.'; end if;
  if o.version <> p_version then raise exception 'This event was changed by someone else. Reload and try again.'; end if;
  if o.status = 'cancelled' then raise exception 'Choose an event that is not cancelled.'; end if;

  -- Dates
  if nd not between 1 and 10 then raise exception 'Choose 1–10 dates.'; end if;
  if coalesce(cardinality(p_times), 0) <> nd or coalesce(cardinality(p_durations), 0) <> nd
    or coalesce(cardinality(p_date_ids), 0) <> nd or exists (select from unnest(p_dates, p_times) x(d, t) where d is null or t is null) then
    raise exception 'Choose a date and start time for each date.'; end if;
  if exists (select from unnest(p_durations) d where d is not null and d not between 15 and 1440) then
    raise exception 'Choose a length between 15 minutes and 24 hours.'; end if;
  if (select count(distinct d) from unnest(p_dates) d) <> nd then raise exception 'Choose different dates.'; end if;
  if o.series_id is not null and nd <> 1 then raise exception 'A repeating plan takes one date.'; end if;
  if nd = 1 then sel_date := 1;
  elsif sel_date is not null and sel_date not between 1 and nd then raise exception 'Choose one of the dates.'; end if;
  select array_agg(bubble_private.local_start(x.d, x.t, o.time_zone) order by x.n) into starts
    from unnest(p_dates, p_times) with ordinality x(d, t, n);
  select id into dpoll from bubble_private.polls where occurrence_id = p_event and kind = 'date';
  select id into ppoll from bubble_private.polls where occurrence_id = p_event and kind = 'place';
  if (select count(*) from unnest(p_date_ids) x where x is not null) <> (select count(distinct x) from unnest(p_date_ids) x)
    or (select count(*) from unnest(p_date_ids) x where x is not null) <>
       (select count(*) from bubble_private.poll_options po where po.poll_id = dpoll and po.id = any(p_date_ids)) then
    raise exception 'Choose dates that are still on the plan.'; end if;
  today := (now() at time zone o.time_zone)::date;
  for i in 1..nd loop
    if o.starts_at is distinct from starts[i] and not exists (select from bubble_private.poll_options po
        where po.id = p_date_ids[i] and po.starts_at = starts[i])
      and (p_dates[i] < today - 1 or p_dates[i] > today + 1827) then
      raise exception 'Choose dates from yesterday to five years ahead.';
    end if;
  end loop;

  -- Places
  if p_location_kind = 'online' then
    if np <> 0 then raise exception 'An online plan has no places.'; end if;
    if new_link is null then raise exception 'Enter a link for the event.'; end if;
    sel_place := null;
  else
    new_link := null;
    if np not between 1 and 10 then raise exception 'Choose 1–10 places.'; end if;
    if o.series_id is not null and np <> 1 then raise exception 'A repeating plan takes one place.'; end if;
    select array_agg(btrim(x) order by n) into labels from unnest(p_places) with ordinality t(x, n);
    if exists (select from unnest(labels) l where l is null or length(l) not between 1 and 200) then
      raise exception 'Use up to 200 characters for the place.'; end if;
    if np > 1 and exists (select from unnest(labels) l where length(l) > 80) then
      raise exception 'Use up to 80 characters for each place when people vote on places.'; end if;
    if (select count(distinct lower(l)) from unnest(labels) l) <> np then raise exception 'Choose different places.'; end if;
    if coalesce(cardinality(p_place_ids), 0) <> np then raise exception 'Choose places that are still on the plan.'; end if;
    if exists (select from generate_series(1, np) k where (p_places_lat[k] is null) <> (p_places_lng[k] is null)
        or p_places_lat[k] not between -90 and 90 or p_places_lng[k] not between -180 and 180) then
      raise exception 'Choose a place on the map.'; end if;
    if (select count(*) from unnest(p_place_ids) x where x is not null) <> (select count(distinct x) from unnest(p_place_ids) x)
      or (select count(*) from unnest(p_place_ids) x where x is not null) <>
         (select count(*) from bubble_private.poll_options po where po.poll_id = ppoll and po.id = any(p_place_ids)) then
      raise exception 'Choose places that are still on the plan.'; end if;
    if np = 1 then sel_place := 1;
    elsif sel_place is not null and sel_place not between 1 and np then raise exception 'Choose one of the places.'; end if;
  end if;

  -- Sending a poll again
  if coalesce(p_resend_dates, false) and nd < 2 then raise exception 'Choose at least two dates to vote on.'; end if;
  if coalesce(p_resend_places, false) and np < 2 then raise exception 'Choose at least two places to vote on.'; end if;
  if resend then
    first_start := (select min(s) from unnest(starts) s);
    if p_poll_closes is null then raise exception 'Choose when voting closes.'; end if;
    if p_poll_closes <= now() then raise exception 'Choose a voting deadline that has not passed.'; end if;
    if p_poll_closes >= first_start then raise exception 'Choose a voting deadline before the plan starts.'; end if;
  end if;

  set constraints bubble_private.poll_options_poll_id_position_key deferred;

  -- The date poll
  if nd = 1 then
    delete from bubble_private.polls where id = dpoll;
  else
    if dpoll is null then
      insert into bubble_private.polls (occurrence_id, kind) values (p_event, 'date') returning id into dpoll;
    end if;
    select id into d_was_chosen from bubble_private.poll_options where poll_id = dpoll and chosen;
    delete from bubble_private.poll_options where poll_id = dpoll and id <> all(coalesce(p_date_ids, '{}'::uuid[]));
    update bubble_private.poll_options set starts_at = timestamptz '2000-01-01' + "position" * interval '1 minute'
      where poll_id = dpoll;
    for i in 1..nd loop
      if p_date_ids[i] is null then
        insert into bubble_private.poll_options (poll_id, kind, starts_at, duration_minutes, "position")
          values (dpoll, 'date', starts[i], p_durations[i], i - 1);
        added_dates := added_dates + 1;
      else
        update bubble_private.poll_options set starts_at = starts[i], duration_minutes = p_durations[i], "position" = i - 1
          where id = p_date_ids[i];
      end if;
    end loop;
    update bubble_private.poll_options set chosen = false where poll_id = dpoll and chosen;
    if sel_date is not null then
      update bubble_private.poll_options set chosen = true where poll_id = dpoll and "position" = sel_date - 1
        returning id into d_chosen;
    end if;
    if coalesce(p_resend_dates, false) then
      update bubble_private.polls set closed_at = null, closes_at = p_poll_closes where id = dpoll;
    elsif d_chosen is not null and d_chosen is distinct from d_was_chosen then
      update bubble_private.polls set closed_at = coalesce(closed_at, clock_timestamp()) where id = dpoll;
    end if;
  end if;

  -- The place poll
  if np < 2 then
    delete from bubble_private.polls where id = ppoll;
  else
    if ppoll is null then
      insert into bubble_private.polls (occurrence_id, kind) values (p_event, 'place') returning id into ppoll;
    end if;
    select id into p_was_chosen from bubble_private.poll_options where poll_id = ppoll and chosen;
    delete from bubble_private.poll_options where poll_id = ppoll and id <> all(coalesce(p_place_ids, '{}'::uuid[]));
    update bubble_private.poll_options set label = 'moving ' || id where poll_id = ppoll;
    for i in 1..np loop
      if p_place_ids[i] is null then
        insert into bubble_private.poll_options (poll_id, kind, label, latitude, longitude, "position")
          values (ppoll, 'place', labels[i], p_places_lat[i], p_places_lng[i], i - 1);
        added_places := added_places + 1;
      else
        update bubble_private.poll_options set label = labels[i], latitude = p_places_lat[i], longitude = p_places_lng[i],
          "position" = i - 1 where id = p_place_ids[i];
      end if;
    end loop;
    update bubble_private.poll_options set chosen = false where poll_id = ppoll and chosen;
    if sel_place is not null then
      update bubble_private.poll_options set chosen = true where poll_id = ppoll and "position" = sel_place - 1
        returning id into p_chosen;
    end if;
    if coalesce(p_resend_places, false) then
      update bubble_private.polls set closed_at = null, closes_at = p_poll_closes where id = ppoll;
    elsif p_chosen is not null and p_chosen is distinct from p_was_chosen then
      update bubble_private.polls set closed_at = coalesce(closed_at, clock_timestamp()) where id = ppoll;
    end if;
  end if;

  -- The plan itself
  if sel_date is not null then
    new_status := 'confirmed'; new_starts := starts[sel_date]; new_local_date := p_dates[sel_date];
    new_local_time := p_times[sel_date]; new_duration := p_durations[sel_date];
  else
    new_status := 'proposed'; new_starts := null; new_local_date := null;
    new_local_time := p_times[1]; new_duration := o.duration_minutes;
  end if;
  if p_location_kind = 'online' then
    new_place := null; new_lat := null; new_lng := null; new_open := false;
  elsif sel_place is not null then
    new_place := labels[sel_place]; new_lat := p_places_lat[sel_place]; new_lng := p_places_lng[sel_place]; new_open := false;
  else
    new_place := null; new_lat := null; new_lng := null; new_open := true;
  end if;
  begin
    update bubble_private.event_occurrences set title = new_title, note = new_note, location_kind = p_location_kind,
      link = new_link, place = new_place, place_lat = new_lat, place_lng = new_lng, place_open = new_open,
      status = new_status, starts_at = new_starts, local_date = new_local_date, local_time = new_local_time,
      duration_minutes = new_duration, version = version + 1, edited_at = now() where id = p_event;
  exception when unique_violation then
    raise exception 'Choose a different date: another gathering in this series is on that day.';
  end;

  -- Telling people
  date_changed := new_starts is not null and o.starts_at is distinct from new_starts;
  place_changed := new_place is not null and o.place is distinct from new_place;
  if date_changed then
    note_text := 'The date is now ' || bubble_private.plan_when(new_starts, o.time_zone) || '.';
  end if;
  if place_changed then
    note_text := btrim(note_text || ' The place is now ' || new_place || '.');
  end if;
  if resend then
    note_text := btrim(note_text || ' Voting is open again'
      || case when added_dates + added_places > 0 then ' with ' || concat_ws(' and ',
          case when added_dates > 0 and coalesce(p_resend_dates, false) then added_dates || case when added_dates = 1 then ' new date' else ' new dates' end end,
          case when added_places > 0 and coalesce(p_resend_places, false) then added_places || case when added_places = 1 then ' new place' else ' new places' end end) else '' end
      || ' until ' || bubble_private.plan_when(p_poll_closes, o.time_zone) || '.');
  end if;
  if note_text <> '' then
    if o.post_id is not null then
      insert into bubble_private.replies (post_id, author_id, body) values (o.post_id, auth.uid(), left(note_text, 1000));
    end if;
    detail := case when resend then 'poll' else 'changed' end;
    for target in select m.user_id from bubble_private.members m
        where m.bubble_id = o.bubble_id and m.status = 'active' and m.user_id <> auth.uid()
          and not bubble_private.is_blocked(m.user_id, auth.uid()) loop
      perform bubble_private.notify(target, 'event_updated', 'event_updated:' || p_event || ':' || detail, null, true,
        o.bubble_id, auth.uid(), null, null, p_event, null, null, detail);
    end loop;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

revoke all on function public.edit_plan(uuid, integer, text, text, text, text, date[], time[], integer[], uuid[], integer,
  text[], double precision[], double precision[], uuid[], integer, boolean, boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function public.edit_plan(uuid, integer, text, text, text, text, date[], time[], integer[], uuid[], integer,
  text[], double precision[], double precision[], uuid[], integer, boolean, boolean, timestamptz) to authenticated;

commit;
