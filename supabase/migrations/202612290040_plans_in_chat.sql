-- A plan shows as a card in its bubble's chat, so people can answer it where they talk. And any chat message can be
-- answered privately.

alter table bubble_private.chat_messages add column event_id uuid unique references bubble_private.event_occurrences(id) on delete cascade;

CREATE OR REPLACE FUNCTION bubble_private.chat_message_json(p_message uuid, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', c.id, 'bubbleId', c.bubble_id, 'seq', c.seq, 'senderId', c.sender_id,
    'senderName', pr.display_name, 'body', c.body, 'createdAt', c.created_at,
    'threadId', c.thread_root,
    'thread', bubble_private.thread_json(c.id, p_viewer),
    'lore', exists (select from bubble_private.lore l where l.chat_message_id = c.id),
    'bet', bubble_private.bet_json(c.id, p_viewer),
    'update', bubble_private.update_json(c.post_id),
    'plan', case when c.event_id is not null then bubble_private.event_json(c.event_id, p_viewer, false) end,
    'replyTo', case when c.is_answer then coalesce((select jsonb_build_object('id', o.id, 'senderName', op.display_name,
        'excerpt', left(regexp_replace(o.body, '\s+', ' ', 'g'), 140))
      from bubble_private.chat_messages o join bubble_private.profiles op on op.user_id = o.sender_id
      where o.id = c.reply_to and bubble_private.can_read_chat(o, p_viewer)),
      jsonb_build_object('id', null, 'senderName', null, 'excerpt', null)) end,
    'reactions', bubble_private.chat_reactions_json(c.id, p_viewer),
    'attachments', coalesce((select jsonb_agg(bubble_private.media_json(m) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
      where t.chat_message_id = c.id), '[]'::jsonb))
  from bubble_private.chat_messages c join bubble_private.profiles pr on pr.user_id = c.sender_id
  where c.id = p_message;
$function$;

CREATE OR REPLACE FUNCTION bubble_private.chat_changed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid; bid uuid := case when tg_op = 'DELETE' then old.bubble_id else new.bubble_id end;
begin
  if tg_op = 'INSERT' and new.thread_root is not null then
    -- A thread is between the people in it.
    for target in select distinct c.sender_id from bubble_private.chat_messages c
        join bubble_private.members m on m.bubble_id = bid and m.user_id = c.sender_id and m.status = 'active'
        where (c.id = new.thread_root or c.thread_root = new.thread_root) and c.sender_id <> new.sender_id
          and not bubble_private.is_blocked(c.sender_id, new.sender_id) loop
      perform bubble_private.notify(target, 'thread', 'thread:' || new.thread_root, 'thread:' || new.id, true, bid, new.sender_id,
        null, null, null, null, null, new.thread_root::text);
    end loop;
  -- A new plan already tells everyone by itself.
  elsif tg_op = 'INSERT' and new.event_id is null then
    for target in select m.user_id from bubble_private.members m
        where m.bubble_id = bid and m.status = 'active' and m.user_id <> new.sender_id
          and not bubble_private.is_blocked(m.user_id, new.sender_id) loop
      perform bubble_private.notify(target, 'chat', 'chat:' || bid, 'chat:' || new.id, true, bid, new.sender_id,
        null, null, null, null, null);
    end loop;
  end if;
  perform bubble_private.signal_bubble(bid, 'chat');
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.create_event(p_bubble uuid, p_title text, p_location_kind text, p_time_zone text, p_time time without time zone, p_dates date[], p_request uuid, p_note text DEFAULT ''::text, p_place text DEFAULT NULL::text, p_link text DEFAULT NULL::text, p_duration_minutes integer DEFAULT NULL::integer, p_repeat text DEFAULT NULL::text, p_count integer DEFAULT NULL::integer, p_choices text[] DEFAULT '{}'::text[], p_places text[] DEFAULT '{}'::text[], p_poll_closes timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reminder integer DEFAULT 120, p_cover uuid DEFAULT NULL::uuid, p_description text DEFAULT ''::text, p_times time without time zone[] DEFAULT NULL::time without time zone[], p_durations integer[] DEFAULT NULL::integer[], p_place_lat double precision DEFAULT NULL::double precision, p_place_lng double precision DEFAULT NULL::double precision, p_places_lat double precision[] DEFAULT NULL::double precision[], p_places_lng double precision[] DEFAULT NULL::double precision[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  claim record; output jsonb; first_id uuid; new_series uuid; ids uuid[]; new_post uuid;
  new_title text := btrim(coalesce(p_title, '')); new_note text := btrim(coalesce(p_note, ''));
  new_description text := btrim(coalesce(p_description, ''));
  new_place text := nullif(btrim(coalesce(p_place, '')), ''); new_link text := nullif(btrim(coalesce(p_link, '')), '');
  dates date[]; slot_times time[]; slot_durations integer[]; choices text[]; places text[]; place_lats double precision[];
  place_lngs double precision[]; today date; polling boolean; first_start timestamptz; single_duration integer;
  next_seq bigint;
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

  -- The card in the chat. A plan that repeats gets one, for its first date.
  insert into bubble_private.bubble_chats (bubble_id, last_seq) values (p_bubble, 1)
    on conflict (bubble_id) do update set last_seq = bubble_private.bubble_chats.last_seq + 1
    returning last_seq into next_seq;
  insert into bubble_private.chat_messages (bubble_id, seq, sender_id, body, event_id)
    values (p_bubble, next_seq, auth.uid(), new_title, first_id);
  insert into bubble_private.chat_reads (bubble_id, user_id, read_seq) values (p_bubble, auth.uid(), next_seq)
    on conflict (bubble_id, user_id) do update set read_seq = greatest(bubble_private.chat_reads.read_seq, excluded.read_seq);

  output := bubble_private.event_json(first_id, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_event' and request_id = p_request;
  return output;
end $function$;

-- Private replies to a chat message.
alter table bubble_private.messages add column source_chat_id uuid references bubble_private.chat_messages(id) on delete set null;
alter table bubble_private.messages drop constraint messages_source_kind_check;
alter table bubble_private.messages add constraint messages_source_kind_check check (source_kind in ('post', 'reply', 'chat'));
alter table bubble_private.messages add constraint messages_source_chat_check check (source_chat_id is null or source_kind = 'chat');
create index messages_source_chat_id_idx on bubble_private.messages (source_chat_id) where source_chat_id is not null;

CREATE OR REPLACE FUNCTION bubble_private.message_source(p_message bubble_private.messages, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare rep bubble_private.replies; post bubble_private.posts; said bubble_private.chat_messages; shown text;
begin
  if p_message.source_kind is null then return null; end if;
  if p_message.source_kind = 'chat' then
    select * into said from bubble_private.chat_messages where id = p_message.source_chat_id;
    if said.id is null or not bubble_private.can_read_chat(said, p_viewer)
        or not exists (select from bubble_private.bubbles b where b.id = said.bubble_id and b.status = 'active') then
      return jsonb_build_object('kind', 'chat', 'available', false); end if;
    return jsonb_build_object('kind', 'chat', 'available', true, 'postId', null, 'replyId', null, 'bubbleId', said.bubble_id,
      'bubbleName', (select b.name from bubble_private.bubbles b where b.id = said.bubble_id),
      'authorName', (select p.display_name from bubble_private.profiles p where p.user_id = said.sender_id),
      'excerpt', left(regexp_replace(said.body, '\s+', ' ', 'g'), 140));
  end if;
  if p_message.source_kind = 'reply' then
    select * into rep from bubble_private.replies where id = p_message.source_reply_id;
    select * into post from bubble_private.posts where id = rep.post_id;
  else
    select * into post from bubble_private.posts where id = p_message.source_post_id;
  end if;
  if post.id is null or not exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.bubble_id = post.bubble_id and m.user_id = p_viewer and m.status = 'active' and b.status = 'active') then
    return jsonb_build_object('kind', p_message.source_kind, 'available', false);
  end if;
  shown := case when p_message.source_kind = 'reply' then rep.body else coalesce(nullif(btrim(post.body), ''),
    (select a.title from bubble_private.activities a where a.post_id = post.id), '') end;
  return jsonb_build_object('kind', p_message.source_kind, 'available', true, 'postId', post.id, 'replyId', rep.id,
    'bubbleId', post.bubble_id, 'bubbleName', (select b.name from bubble_private.bubbles b where b.id = post.bubble_id),
    'authorName', (select p.display_name from bubble_private.profiles p
      where p.user_id = case when p_message.source_kind = 'reply' then rep.author_id else post.author_id end),
    'excerpt', left(shown, 140));
end $function$;

drop function public.send_dm(uuid, text, uuid, uuid, uuid, uuid[]);
CREATE OR REPLACE FUNCTION public.send_dm(p_recipient uuid, p_body text, p_request uuid, p_source_post uuid DEFAULT NULL::uuid, p_source_reply uuid DEFAULT NULL::uuid, p_media uuid[] DEFAULT '{}'::uuid[], p_source_chat uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare claim record; output jsonb; thread record; msg bubble_private.messages; new_body text := btrim(coalesce(p_body, ''));
  media uuid[] := coalesce(p_media, '{}'); media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
  uid uuid := auth.uid(); source_post uuid; source_author uuid; said bubble_private.chat_messages;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
    raise exception 'Use 1–2000 characters for a message.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files in a message.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  if num_nonnulls(p_source_post, p_source_reply, p_source_chat) > 1 then raise exception 'Choose one post or reply to answer.'; end if;
  perform bubble_private.require_can_message(p_recipient);
  select * into claim from bubble_private.claim_request('send_dm', p_request,
    jsonb_build_object('recipient', p_recipient, 'body', new_body, 'post', p_source_post, 'reply', p_source_reply,
      'chat', p_source_chat, 'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;

  if p_source_post is not null or p_source_reply is not null then
    if p_source_reply is not null then
      select r.post_id, r.author_id into source_post, source_author from bubble_private.replies r where r.id = p_source_reply;
    else
      select p.id, p.author_id into source_post, source_author from bubble_private.posts p where p.id = p_source_post;
    end if;
    if source_post is null or not exists (select from bubble_private.posts p
        where p.id = source_post and bubble_private.is_active_member(p.bubble_id, uid)
          and bubble_private.is_active_member(p.bubble_id, p_recipient)
          and (select b.status from bubble_private.bubbles b where b.id = p.bubble_id) = 'active')
      then raise exception 'Post not found.'; end if;
    if source_author <> p_recipient then raise exception 'Choose a post or reply written by this person.'; end if;
  end if;

  if p_source_chat is not null then
    said := bubble_private.require_chat_message(p_source_chat);
    if not bubble_private.can_read_chat(said, p_recipient) then raise exception 'Message not found.'; end if;
    if said.sender_id <> p_recipient then raise exception 'Choose a message written by this person.'; end if;
  end if;

  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = uid and m.bubble_id is null and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;

  insert into bubble_private.dm_threads (user_a, user_b) values (least(uid, p_recipient), greatest(uid, p_recipient))
    on conflict do nothing;
  select * into thread from bubble_private.dm_threads
    where user_a = least(uid, p_recipient) and user_b = greatest(uid, p_recipient) for update;
  insert into bubble_private.messages (thread_id, seq, sender_id, body, source_kind, source_post_id, source_reply_id, source_chat_id)
    values (thread.id, thread.last_seq + 1, uid, new_body,
      case when p_source_reply is not null then 'reply' when p_source_post is not null then 'post' when p_source_chat is not null then 'chat' end,
      p_source_post, p_source_reply, p_source_chat) returning * into msg;
  insert into bubble_private.attachments (media_id, message_id, position)
    select t.id, msg.id, (t.n - 1)::smallint from unnest(media) with ordinality as t(id, n);
  update bubble_private.dm_threads set last_seq = msg.seq, last_message_at = msg.created_at where id = thread.id;
  -- Your own message is read by you.
  insert into bubble_private.dm_read_state (thread_id, user_id, read_seq) values (thread.id, uid, msg.seq)
    on conflict (thread_id, user_id) do update set read_seq = greatest(bubble_private.dm_read_state.read_seq, excluded.read_seq);

  output := jsonb_build_object('thread', bubble_private.dm_thread_json(thread.id, uid),
    'message', bubble_private.message_json(msg.id, uid));
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'send_dm' and request_id = p_request;
  return output;
end $function$;

revoke all on function public.send_dm(uuid, text, uuid, uuid, uuid, uuid[], uuid) from public, anon;
grant execute on function public.send_dm(uuid, text, uuid, uuid, uuid, uuid[], uuid) to authenticated;
