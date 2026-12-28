begin;

-- Hosting and introductions.
--
-- A confirmed get-together has one host, whoever planned it, and anyone they share the keys with. For that one night
-- they can speak to the guests, list what the house needs, open the door and call it a night. Running the bubble does
-- not make you the host of somebody else's evening.
--
-- An introduction now carries a line in the introducer's words, shown to both people and kept at the top of their
-- conversation. Two people who already share a bubble can be introduced too: knowing of someone isn't knowing them.

create table bubble_private.event_doors (
  occurrence_id uuid primary key references bubble_private.event_occurrences on delete cascade,
  opened_at timestamptz,
  ended_at timestamptz,
  -- The host's words to the guests. Only the latest are kept.
  words text check (length(words) between 1 and 200),
  words_by uuid references bubble_private.profiles(user_id) on delete set null,
  words_at timestamptz,
  check (ended_at is null or opened_at is not null)
);
create table bubble_private.event_cohosts (
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  primary key (occurrence_id, user_id)
);
create table bubble_private.event_needs (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  title text not null check (length(title) between 1 and 60),
  claimed_by uuid references bubble_private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index on bubble_private.event_needs (occurrence_id, created_at);
create table bubble_private.event_arrivals (
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  arrived_at timestamptz not null default clock_timestamp(),
  primary key (occurrence_id, user_id)
);
-- What a guest wants the host to know, such as an allergy. Only the hosts and the guest ever see it.
create table bubble_private.event_guest_notes (
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  note text not null check (length(note) between 1 and 120),
  primary key (occurrence_id, user_id)
);
create table bubble_private.event_thanks (
  occurrence_id uuid not null references bubble_private.event_occurrences on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  note text not null check (length(note) <= 200),
  created_at timestamptz not null default clock_timestamp(),
  primary key (occurrence_id, user_id)
);
create index on bubble_private.event_cohosts (user_id);
create index on bubble_private.event_needs (claimed_by);
create index on bubble_private.event_arrivals (user_id);
create index on bubble_private.event_guest_notes (user_id);
create index on bubble_private.event_thanks (user_id);

alter table bubble_private.event_doors enable row level security;
alter table bubble_private.event_cohosts enable row level security;
alter table bubble_private.event_needs enable row level security;
alter table bubble_private.event_arrivals enable row level security;
alter table bubble_private.event_guest_notes enable row level security;
alter table bubble_private.event_thanks enable row level security;
revoke all on bubble_private.event_doors, bubble_private.event_cohosts, bubble_private.event_needs,
  bubble_private.event_arrivals, bubble_private.event_guest_notes, bubble_private.event_thanks
  from public, anon, authenticated;

alter table bubble_private.introductions add column why text not null default '' check (length(why) <= 140);

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat',
    'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched'));

-- Hosting helpers ----------------------------------------------------------------------------------------------------

create function bubble_private.is_host(p_event uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.event_occurrences o
    where o.id = p_event and bubble_private.is_active_member(o.bubble_id, p_user)
      and (o.organizer_id = p_user or exists (select from bubble_private.event_cohosts c
        where c.occurrence_id = o.id and c.user_id = p_user)));
$$;

-- When a get-together is over: at last call, or by itself. One without a length is given four hours, and a night
-- that is still going when its time is up gets four more.
create function bubble_private.event_ends(p_event uuid) returns timestamptz
language sql stable set search_path = '' as $$
  select coalesce(d.ended_at, greatest(o.starts_at, d.opened_at) + make_interval(mins => coalesce(o.duration_minutes, 240))
    + case when d.opened_at is null then interval '0' else interval '4 hours' end)
  from bubble_private.event_occurrences o left join bubble_private.event_doors d on d.occurrence_id = o.id
  where o.id = p_event;
$$;

-- planned, open or over; null until there is a date, and once cancelled.
create function bubble_private.event_phase(p_event uuid) returns text
language sql stable set search_path = '' as $$
  select case when o.status <> 'confirmed' then null
    when bubble_private.event_ends(o.id) <= now() then 'over'
    when exists (select from bubble_private.event_doors d where d.occurrence_id = o.id and d.opened_at is not null) then 'open'
    else 'planned' end
  from bubble_private.event_occurrences o where o.id = p_event;
$$;

-- Finds the event, checks the person may act on it, and locks it. p_host asks for a host.
create function bubble_private.house(p_event uuid, p_host boolean) returns bubble_private.event_occurrences
language plpgsql set search_path = '' as $$
declare o bubble_private.event_occurrences;
begin
  perform bubble_private.verified_email();
  perform bubble_private.event_for(p_event);
  select * into o from bubble_private.event_occurrences where id = p_event for update;
  if p_host and not bubble_private.is_host(p_event, auth.uid()) then raise exception 'Only the host can do that.'; end if;
  if o.status <> 'confirmed' then raise exception 'Choose a confirmed event that is not cancelled.'; end if;
  return o;
end $$;

create function bubble_private.person_json(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('userId', user_id, 'displayName', display_name) from bubble_private.profiles where user_id = p_user;
$$;

create function bubble_private.hosting_json(p_event uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'opensFrom', o.starts_at - interval '3 hours', 'openedAt', d.opened_at,
    'words', case when d.words is not null then
      jsonb_build_object('text', d.words, 'by', bubble_private.person_json(d.words_by), 'at', d.words_at) end,
    'cohosts', coalesce((select jsonb_agg(bubble_private.person_json(c.user_id) order by p.display_name, c.user_id)
      from bubble_private.event_cohosts c join bubble_private.profiles p on p.user_id = c.user_id
      where c.occurrence_id = o.id and bubble_private.is_active_member(o.bubble_id, c.user_id)), '[]'::jsonb),
    'needs', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title,
        'claimedBy', case when bubble_private.is_active_member(o.bubble_id, n.claimed_by)
          then bubble_private.person_json(n.claimed_by) end) order by n.created_at, n.id)
      from bubble_private.event_needs n where n.occurrence_id = o.id), '[]'::jsonb),
    'inside', coalesce((select jsonb_agg(bubble_private.person_json(a.user_id) order by a.arrived_at, a.user_id)
      from bubble_private.event_arrivals a
      where a.occurrence_id = o.id and bubble_private.is_active_member(o.bubble_id, a.user_id)), '[]'::jsonb),
    'myNote', (select g.note from bubble_private.event_guest_notes g where g.occurrence_id = o.id and g.user_id = p_viewer),
    -- Null for guests, so nobody's allergy is anyone else's business.
    'guestNotes', case when bubble_private.is_host(o.id, p_viewer) then coalesce((
      select jsonb_agg(bubble_private.person_json(g.user_id) || jsonb_build_object('note', g.note) order by p.display_name, g.user_id)
      from bubble_private.event_guest_notes g join bubble_private.profiles p on p.user_id = g.user_id
      where g.occurrence_id = o.id and bubble_private.is_active_member(o.bubble_id, g.user_id)
        and not exists (select from bubble_private.rsvps r where r.occurrence_id = o.id and r.user_id = g.user_id
          and r.response = 'no')), '[]'::jsonb) end,
    'thanks', coalesce((select jsonb_agg(bubble_private.person_json(t.user_id) || jsonb_build_object('note', t.note)
        order by t.created_at, t.user_id)
      from bubble_private.event_thanks t
      where t.occurrence_id = o.id and bubble_private.is_active_member(o.bubble_id, t.user_id)
        and not bubble_private.is_blocked(p_viewer, t.user_id)), '[]'::jsonb))
  from bubble_private.event_occurrences o left join bubble_private.event_doors d on d.occurrence_id = o.id
  where o.id = p_event and o.status = 'confirmed';
$$;

-- Tells the people who said yes or maybe, except whoever is speaking.
create function bubble_private.tell_guests(o bubble_private.event_occurrences, p_kind text, p_key text, p_push_key text,
  p_collapse boolean) returns void
language plpgsql set search_path = '' as $$
declare guest uuid;
begin
  for guest in select r.user_id from bubble_private.rsvps r
      where r.occurrence_id = o.id and r.response in ('yes', 'maybe') and r.user_id <> auth.uid()
        and bubble_private.is_active_member(o.bubble_id, r.user_id) and not bubble_private.is_blocked(r.user_id, auth.uid()) loop
    perform bubble_private.notify(guest, p_kind, p_key, p_push_key, p_collapse, o.bubble_id, auth.uid(), null, null, o.id, null, null);
  end loop;
end $$;

create function bubble_private.tell_hosts(o bubble_private.event_occurrences, p_kind text) returns void
language plpgsql set search_path = '' as $$
declare host uuid;
begin
  for host in select o.organizer_id union select c.user_id from bubble_private.event_cohosts c where c.occurrence_id = o.id loop
    if host <> auth.uid() and bubble_private.is_active_member(o.bubble_id, host) and not bubble_private.is_blocked(host, auth.uid()) then
      perform bubble_private.notify(host, p_kind, p_kind || ':' || o.id || ':' || auth.uid(), null, false, o.bubble_id, auth.uid(),
        null, null, o.id, null, null);
    end if;
  end loop;
end $$;

create function bubble_private.house_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  select o.bubble_id into bid from bubble_private.event_occurrences o
    where o.id = case when tg_op = 'DELETE' then old.occurrence_id else new.occurrence_id end;
  if bid is not null then perform bubble_private.signal_bubble(bid, 'events'); end if;
  return null;
end $$;
create trigger event_doors_signal after insert or update or delete on bubble_private.event_doors
  for each row execute function bubble_private.house_changed();
create trigger event_cohosts_signal after insert or delete on bubble_private.event_cohosts
  for each row execute function bubble_private.house_changed();
create trigger event_needs_signal after insert or update or delete on bubble_private.event_needs
  for each row execute function bubble_private.house_changed();
create trigger event_arrivals_signal after insert or delete on bubble_private.event_arrivals
  for each row execute function bubble_private.house_changed();
create trigger event_guest_notes_signal after insert or update or delete on bubble_private.event_guest_notes
  for each row execute function bubble_private.house_changed();
create trigger event_thanks_signal after insert or update or delete on bubble_private.event_thanks
  for each row execute function bubble_private.house_changed();

-- A get-together moved to a later time hasn't happened yet, whatever its door says.
create function bubble_private.event_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update bubble_private.event_doors set opened_at = null, ended_at = null where occurrence_id = new.id and opened_at is not null;
  delete from bubble_private.event_arrivals where occurrence_id = new.id;
  return null;
end $$;
create trigger event_moved after update on bubble_private.event_occurrences
  for each row when (old.starts_at is distinct from new.starts_at and new.starts_at > now())
  execute function bubble_private.event_moved();

-- Hosting ------------------------------------------------------------------------------------------------------------

-- Shares or takes back the keys. Only the person who planned it can.
create function public.set_cohost(p_event uuid, p_user uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences := bubble_private.house(p_event, true);
begin
  if o.organizer_id <> auth.uid() then raise exception 'Only the host can do that.'; end if;
  if p_on is null or p_user is null or p_user = auth.uid() or not bubble_private.is_active_member(o.bubble_id, p_user) then
    raise exception 'Choose someone else in this bubble.'; end if;
  if not p_on then
    delete from bubble_private.event_cohosts where occurrence_id = p_event and user_id = p_user;
  elsif not exists (select from bubble_private.event_cohosts where occurrence_id = p_event and user_id = p_user) then
    if (select count(*) from bubble_private.event_cohosts where occurrence_id = p_event) >= 3 then
      raise exception 'Choose up to three people to share the keys with.'; end if;
    insert into bubble_private.event_cohosts (occurrence_id, user_id) values (p_event, p_user);
    perform bubble_private.notify(p_user, 'cohost', 'cohost:' || p_event, null, false, o.bubble_id, auth.uid(), null, null, p_event, null, null);
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- A few words to everyone coming. Saying something new replaces it, and phones buzz at most once an hour for it.
create function public.say_to_guests(p_event uuid, p_words text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences := bubble_private.house(p_event, true); said text := btrim(coalesce(p_words, ''));
begin
  if length(said) not between 1 and 200 then raise exception 'Use 1–200 characters for your words.'; end if;
  if bubble_private.event_phase(p_event) = 'over' then raise exception 'This get-together is over.'; end if;
  insert into bubble_private.event_doors as d (occurrence_id, words, words_by, words_at) values (p_event, said, auth.uid(), clock_timestamp())
    on conflict (occurrence_id) do update set words = excluded.words, words_by = excluded.words_by, words_at = excluded.words_at;
  perform bubble_private.tell_guests(o, 'host_said', 'said:' || p_event,
    'said:' || p_event || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDDHH24'), true);
  return bubble_private.event_json(p_event, auth.uid());
end $$;

create function public.add_house_need(p_event uuid, p_title text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences := bubble_private.house(p_event, true); claim record;
  new_title text := regexp_replace(btrim(coalesce(p_title, '')), '\s+', ' ', 'g');
begin
  if length(new_title) not between 1 and 60 then raise exception 'Use 1–60 characters for what you need.'; end if;
  select * into claim from bubble_private.claim_request('add_house_need', p_request, jsonb_build_object('event', p_event, 'title', new_title));
  if not claim.replay then
    if bubble_private.event_phase(p_event) = 'over' then raise exception 'This get-together is over.'; end if;
    if (select count(*) from bubble_private.event_needs where occurrence_id = p_event) >= 20 then
      raise exception 'Keep the list to 20 things.'; end if;
    insert into bubble_private.event_needs (occurrence_id, title) values (p_event, new_title);
    update bubble_private.request_keys set result = 'true'::jsonb
      where actor = auth.uid() and operation = 'add_house_need' and request_id = p_request;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

create function public.remove_house_need(p_need uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid;
begin
  select occurrence_id into eid from bubble_private.event_needs where id = p_need;
  perform bubble_private.house(eid, true);
  delete from bubble_private.event_needs where id = p_need;
  return bubble_private.event_json(eid, auth.uid());
end $$;

-- "I've got it", or handing it back. A host can hand back anybody's.
create function public.claim_house_need(p_need uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eid uuid; o bubble_private.event_occurrences; holder uuid; uid uuid := auth.uid();
begin
  select occurrence_id into eid from bubble_private.event_needs where id = p_need;
  o := bubble_private.house(eid, false);
  if p_on is null then raise exception 'Choose whether you’ll bring it.'; end if;
  if bubble_private.event_phase(eid) = 'over' then raise exception 'This get-together is over.'; end if;
  select claimed_by into holder from bubble_private.event_needs where id = p_need;
  if not bubble_private.is_active_member(o.bubble_id, holder) then holder := null; end if;
  if holder is not null and holder <> uid and (p_on or not bubble_private.is_host(eid, uid)) then
    raise exception '% already has that.', (select display_name from bubble_private.profiles where user_id = holder); end if;
  update bubble_private.event_needs set claimed_by = case when p_on then uid end where id = p_need;
  return bubble_private.event_json(eid, uid);
end $$;

-- From three hours before the start. A door closed by mistake can be opened again for two hours, without another alert.
create function public.open_door(p_event uuid, p_words text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences := bubble_private.house(p_event, true); d bubble_private.event_doors;
  said text := nullif(btrim(coalesce(p_words, '')), '');
begin
  if length(said) > 200 then raise exception 'Use 1–200 characters for your words.'; end if;
  select * into d from bubble_private.event_doors where occurrence_id = p_event;
  if d.opened_at is not null and d.ended_at is null and bubble_private.event_phase(p_event) = 'open' then
    return bubble_private.event_json(p_event, auth.uid()); end if;
  if now() < o.starts_at - interval '3 hours' then raise exception 'You can open the door from three hours before.'; end if;
  if bubble_private.event_phase(p_event) = 'over' and (d.ended_at is null or d.ended_at < now() - interval '2 hours') then
    raise exception 'This get-together is over.'; end if;
  insert into bubble_private.event_doors as x (occurrence_id, opened_at, words, words_by, words_at)
    values (p_event, now(), said, case when said is not null then auth.uid() end, case when said is not null then clock_timestamp() end)
    on conflict (occurrence_id) do update set opened_at = coalesce(x.opened_at, excluded.opened_at), ended_at = null,
      words = coalesce(excluded.words, x.words), words_by = coalesce(excluded.words_by, x.words_by),
      words_at = coalesce(excluded.words_at, x.words_at);
  perform bubble_private.tell_guests(o, 'door_open', 'door:' || p_event || ':' || extract(epoch from o.starts_at)::bigint, null, false);
  return bubble_private.event_json(p_event, auth.uid());
end $$;

create function public.last_call(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.house(p_event, true);
  if bubble_private.event_phase(p_event) = 'planned' then raise exception 'Choose a get-together that has started.'; end if;
  update bubble_private.event_doors set ended_at = now()
    where occurrence_id = p_event and opened_at is not null and ended_at is null and bubble_private.event_phase(p_event) = 'open';
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Being a guest ------------------------------------------------------------------------------------------------------

-- "I'm here". It counts as a yes, and the hosts are told once.
create function public.arrive(p_event uuid, p_here boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences := bubble_private.house(p_event, false); uid uuid := auth.uid(); fresh integer;
begin
  if p_here is null then raise exception 'Choose whether you’re here.'; end if;
  if bubble_private.event_phase(p_event) <> 'open' then raise exception 'The door isn’t open.'; end if;
  if bubble_private.is_host(p_event, uid) then raise exception 'You’re the host. You’re already inside.'; end if;
  if not p_here then
    delete from bubble_private.event_arrivals where occurrence_id = p_event and user_id = uid;
    return bubble_private.event_json(p_event, uid);
  end if;
  insert into bubble_private.event_arrivals (occurrence_id, user_id) values (p_event, uid) on conflict do nothing;
  get diagnostics fresh = row_count;
  insert into bubble_private.rsvps as r (occurrence_id, user_id, response) values (p_event, uid, 'yes')
    on conflict (occurrence_id, user_id) do update set response = 'yes', updated_at = clock_timestamp() where r.response <> 'yes';
  if fresh > 0 then perform bubble_private.tell_hosts(o, 'arrived'); end if;
  return bubble_private.event_json(p_event, uid);
end $$;

-- An empty note takes it back.
create function public.set_guest_note(p_event uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare said text := btrim(coalesce(p_note, ''));
begin
  perform bubble_private.house(p_event, false);
  if length(said) > 120 then raise exception 'Use up to 120 characters for your note.'; end if;
  if said = '' then
    delete from bubble_private.event_guest_notes where occurrence_id = p_event and user_id = auth.uid();
  else
    insert into bubble_private.event_guest_notes (occurrence_id, user_id, note) values (p_event, auth.uid(), said)
      on conflict (occurrence_id, user_id) do update set note = excluded.note;
  end if;
  return bubble_private.event_json(p_event, auth.uid());
end $$;

-- Once it's over, from the people who came. Words are optional; thanking again changes them.
create function public.thank_host(p_event uuid, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o bubble_private.event_occurrences := bubble_private.house(p_event, false); uid uuid := auth.uid();
  said text := btrim(coalesce(p_note, ''));
begin
  if length(said) > 200 then raise exception 'Use up to 200 characters for your note.'; end if;
  if bubble_private.event_phase(p_event) <> 'over' then raise exception 'You can thank the host once it’s over.'; end if;
  if bubble_private.is_host(p_event, uid) or not (
      exists (select from bubble_private.rsvps r where r.occurrence_id = p_event and r.user_id = uid and r.response = 'yes')
      or exists (select from bubble_private.event_arrivals a where a.occurrence_id = p_event and a.user_id = uid)) then
    raise exception 'Only the guests can thank the host.'; end if;
  insert into bubble_private.event_thanks (occurrence_id, user_id, note) values (p_event, uid, said)
    on conflict (occurrence_id, user_id) do update set note = excluded.note;
  perform bubble_private.tell_hosts(o, 'thanks');
  return bubble_private.event_json(p_event, uid);
end $$;

-- The nights you hosted that had guests, newest first, for your own page.
create function public.list_hosted(p_limit integer default 10) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
  perform bubble_private.verified_email();
  with nights as (
    select o.id, o.title, o.bubble_id, o.local_date, o.starts_at,
      (select count(*)::integer from bubble_private.event_arrivals a where a.occurrence_id = o.id) guests,
      (select count(*)::integer from bubble_private.event_thanks t where t.occurrence_id = o.id
        and not bubble_private.is_blocked(uid, t.user_id)) thanks
    from bubble_private.event_occurrences o
    join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
    join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
    where bubble_private.event_phase(o.id) = 'over' and bubble_private.is_host(o.id, uid)),
  real as (select * from nights where guests > 0 or thanks > 0)
  select jsonb_build_object('nights', (select count(*) from real), 'thanks', (select coalesce(sum(thanks), 0) from real),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'bubbleId', r.bubble_id,
        'localDate', r.local_date, 'guests', r.guests, 'thanks', r.thanks) order by r.starts_at desc, r.id)
      from (select * from real order by starts_at desc, id limit least(greatest(coalesce(p_limit, 10), 1), 50)) r), '[]'::jsonb))
    into result;
  return result;
end $$;

-- Same as before, with hosting added -----------------------------------------------------------------------------------

create or replace function bubble_private.event_json(p_event uuid, p_viewer uuid, p_detail boolean default true) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'bubbleId', o.bubble_id, 'title', o.title, 'status', o.status,
    'startsAt', o.starts_at, 'timeZone', o.time_zone, 'localDate', o.local_date, 'localTime', to_char(o.local_time, 'HH24:MI'),
    'durationMinutes', o.duration_minutes, 'locationKind', o.location_kind, 'place', o.place,
    'organizerId', o.organizer_id, 'organizerName', pr.display_name,
    'series', case when o.series_id is not null then
      jsonb_build_object('id', o.series_id, 'frequency', s.frequency, 'number', o.number, 'count', s.occurrence_count) end,
    'phase', bubble_private.event_phase(o.id), 'hosting', bubble_private.is_host(o.id, p_viewer),
    'myResponse', (select r.response from bubble_private.rsvps r where r.occurrence_id = o.id and r.user_id = p_viewer),
    'counts', (select jsonb_build_object('yes', count(*) filter (where r.response = 'yes'),
        'maybe', count(*) filter (where r.response = 'maybe'), 'no', count(*) filter (where r.response = 'no'))
      from bubble_private.rsvps r join bubble_private.members m
        on m.bubble_id = o.bubble_id and m.user_id = r.user_id and m.status = 'active'
      where r.occurrence_id = o.id))
  || case when not p_detail then '{}'::jsonb else jsonb_build_object(
    'note', o.note, 'link', o.link, 'version', o.version, 'createdAt', o.created_at, 'editedAt', o.edited_at,
    'house', bubble_private.hosting_json(o.id, p_viewer),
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

create or replace function public.list_events(p_bubble uuid, p_scope text, p_after_at timestamptz default null,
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
          when 'upcoming' then e.status = 'confirmed' and bubble_private.event_ends(e.id) > now()
          when 'proposed' then e.status = 'proposed'
          else e.status = 'cancelled' and e.starts_at is not null
            or e.status = 'confirmed' and bubble_private.event_ends(e.id) <= now() end
        and (p_after_at is null or (extract(epoch from coalesce(e.starts_at, e.created_at)) * dir, e.id) > (cursor_key, p_after_id))
      order by k, e.id limit lim + 1) x;
  more := jsonb_array_length(rows) > lim;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(bubble_private.event_json((r ->> 'id')::uuid, auth.uid(), false) order by o), '[]'::jsonb)
      from jsonb_array_elements(rows) with ordinality t(r, o) where o <= lim),
    'nextCursor', case when more then rows -> (lim - 1) end);
end $$;

create or replace function public.list_upcoming_plans(p_after_at timestamptz default null, p_after_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); rows jsonb; more boolean; total integer;
begin
  perform bubble_private.verified_email();
  if (p_after_at is null) <> (p_after_id is null) then raise exception 'Choose a complete cursor.'; end if;

  with mine as (
    select o.id, o.starts_at from bubble_private.event_occurrences o
    join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
    join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
    where o.status = 'confirmed' and bubble_private.event_ends(o.id) > now())
  select (select count(*) from mine),
    (select coalesce(jsonb_agg(jsonb_build_object('at', x.starts_at, 'id', x.id) order by x.starts_at, x.id), '[]'::jsonb)
      from (select id, starts_at from mine
        where p_after_at is null or (starts_at, id) > (p_after_at, p_after_id)
        order by starts_at, id limit lim + 1) x)
    into total, rows;

  more := jsonb_array_length(rows) > lim;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(bubble_private.event_json((r ->> 'id')::uuid, uid, false) order by o), '[]'::jsonb)
      from jsonb_array_elements(rows) with ordinality t(r, o) where o <= lim),
    'nextCursor', case when more then rows -> (lim - 1) end,
    'total', total);
end $$;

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
    when 'reminder' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.event_occurrences e
        where e.id = n.event_id and e.status = 'confirmed' and e.starts_at > now())
      and not exists (select from bubble_private.rsvps r
        where r.occurrence_id = n.event_id and r.user_id = n.user_id and r.response = 'no')
    when 'message' then exists (select from bubble_private.dm_threads t
      where t.id = n.thread_id and n.user_id in (t.user_a, t.user_b))
    when 'chat' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'cohost' then bubble_private.is_host(n.event_id, n.user_id) and bubble_private.event_phase(n.event_id) <> 'over'
    when 'host_said' then bubble_private.event_phase(n.event_id) <> 'over'
      and bubble_private.is_active_member((select e.bubble_id from bubble_private.event_occurrences e where e.id = n.event_id), n.user_id)
    when 'door_open' then bubble_private.event_phase(n.event_id) = 'open'
      and bubble_private.is_active_member((select e.bubble_id from bubble_private.event_occurrences e where e.id = n.event_id), n.user_id)
    when 'arrived' then bubble_private.is_host(n.event_id, n.user_id) and exists (select from bubble_private.event_arrivals a
      where a.occurrence_id = n.event_id and a.user_id = n.actor_id)
    when 'thanks' then bubble_private.is_host(n.event_id, n.user_id) and exists (select from bubble_private.event_thanks t
      where t.occurrence_id = n.event_id and t.user_id = n.actor_id)
    when 'introduction' then exists (select from bubble_private.introductions i
      where i.introducer_id = n.actor_id and i.status = 'pending' and i.expires_at > now()
        and (i.user_a = n.user_id and i.a_response is null or i.user_b = n.user_id and i.b_response is null))
    when 'connected' then bubble_private.connected(n.user_id, n.actor_id)
    when 'matched' then true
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
        when 'chat' then 'New messages in one of your bubbles.'
        when 'reply' then 'Someone replied to you.'
        when 'reaction' then 'Someone reacted to you.'
        when 'member_joined' then 'Someone new joined your bubble.'
        when 'cohost' then 'You’ve been handed the keys.'
        when 'host_said' then 'Your host has something to say.'
        when 'door_open' then 'The door’s open.'
        when 'arrived' then 'Someone’s at the door.'
        when 'thanks' then 'Someone thanked you for hosting.'
        when 'introduction' then 'A friend wants you to meet someone.'
        when 'connected' then 'You both said yes. Say hello.'
        when 'matched' then 'Two people you introduced both said yes.'
        when 'event_created' then 'A new get-together was planned.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind = 'chat' then n.bubble_id end,
        'eventId', case when n.kind in ('cohost', 'host_said', 'door_open', 'arrived', 'thanks') then n.event_id end)));
  end loop;
  return result;
end $$;

-- Introductions ------------------------------------------------------------------------------------------------------

-- Who introduced two people and why, for the top of their conversation. Null once the connection is removed.
create function bubble_private.introduction_json(p_a uuid, p_b uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('by', bubble_private.person_json(c.introduced_by), 'at', c.created_at,
    'why', coalesce((select i.why from bubble_private.introductions i
      where i.user_a = c.user_a and i.user_b = c.user_b and i.status = 'connected' and i.introducer_id = c.introduced_by
      order by i.decided_at desc limit 1), ''))
  from bubble_private.connections c
  where c.user_a = least(p_a, p_b) and c.user_b = greatest(p_a, p_b) and c.introduced_by is not null;
$$;

create function bubble_private.introduced(p_a uuid, p_b uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.connections c where c.user_a = least(p_a, p_b) and c.user_b = greatest(p_a, p_b));
$$;

create or replace function bubble_private.dm_thread_json(p_thread uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', t.id,
    'other', jsonb_build_object('userId', o.user_id, 'displayName', o.display_name),
    'lastSeq', t.last_seq, 'readSeq', coalesce(rs.read_seq, 0), 'unread', t.last_seq - coalesce(rs.read_seq, 0),
    'lastMessageAt', t.last_message_at,
    'canSend', bubble_private.can_message(p_viewer, o.user_id),
    'blockedByMe', exists (select from bubble_private.blocks b where b.blocker_id = p_viewer and b.blocked_id = o.user_id),
    'introduced', exists (select from bubble_private.connections c
      where c.user_a = least(p_viewer, o.user_id) and c.user_b = greatest(p_viewer, o.user_id)),
    'introduction', bubble_private.introduction_json(p_viewer, o.user_id),
    'lastMessage', (select jsonb_build_object('senderId', m.sender_id, 'body', left(m.body, 200),
        'attachmentCount', (select count(*)::integer from bubble_private.attachments a where a.message_id = m.id),
        'createdAt', m.created_at)
      from bubble_private.messages m where m.thread_id = t.id and m.seq = t.last_seq))
  from bubble_private.dm_threads t
  join bubble_private.profiles o on o.user_id = case when t.user_a = p_viewer then t.user_b else t.user_a end
  left join bubble_private.dm_read_state rs on rs.thread_id = t.id and rs.user_id = p_viewer
  where t.id = p_thread and p_viewer in (t.user_a, t.user_b);
$$;

create or replace function public.get_dm(p_user uuid, p_before bigint default null, p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; lim integer := least(greatest(coalesce(p_limit, 30), 1), 50);
  page jsonb; next_before bigint; other record; head jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or p_user = uid then raise exception 'Choose someone else to message.'; end if;
  tid := bubble_private.dm_thread_between(uid, p_user);
  select * into other from bubble_private.profiles where user_id = p_user;
  if other.user_id is null or (tid is null and not bubble_private.connected(uid, p_user)) then
    raise exception 'Person not found.'; end if;

  if tid is null then
    head := jsonb_build_object('id', null, 'other', jsonb_build_object('userId', other.user_id, 'displayName', other.display_name),
      'lastSeq', 0, 'readSeq', 0, 'unread', 0, 'lastMessageAt', null,
      'canSend', bubble_private.can_message(uid, p_user),
      'blockedByMe', exists (select from bubble_private.blocks b where b.blocker_id = uid and b.blocked_id = p_user),
      'introduced', exists (select from bubble_private.connections c
        where c.user_a = least(uid, p_user) and c.user_b = greatest(uid, p_user)),
      'introduction', bubble_private.introduction_json(uid, p_user), 'lastMessage', null);
    return jsonb_build_object('thread', head, 'messages', '[]'::jsonb, 'nextBefore', null);
  end if;

  select coalesce(jsonb_agg(bubble_private.message_json(x.id, uid) order by x.seq desc), '[]'::jsonb), min(x.seq)
    into page, next_before
    from (select m.id, m.seq from bubble_private.messages m
      where m.thread_id = tid and (p_before is null or m.seq < p_before) order by m.seq desc limit lim) x;
  if next_before is not null and next_before <= 1 then next_before := null; end if;
  return jsonb_build_object('thread', bubble_private.dm_thread_json(tid, uid), 'messages', page, 'nextBefore', next_before);
end $$;

create or replace function public.list_introduction_candidates(p_user uuid, p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or not bubble_private.can_message(uid, p_user) then raise exception 'Person not found.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('userId', c.user_id, 'displayName', c.display_name,
        'together', c.together) order by c.together, c.display_name, c.user_id)
    from (select p.user_id, p.display_name, bubble_private.share_bubble(p_user, o.user_id) together from bubble_private.connections_of(uid) o(user_id)
      join bubble_private.profiles p on p.user_id = o.user_id
      where o.user_id <> p_user
        and not bubble_private.is_blocked(uid, o.user_id)
        and not bubble_private.is_blocked(p_user, o.user_id)
        and not bubble_private.introduced(p_user, o.user_id)
        and not exists (select from bubble_private.introductions i
          where i.status = 'pending' and i.expires_at > now()
            and i.user_a = least(p_user, o.user_id) and i.user_b = greatest(p_user, o.user_id))
      order by together, p.display_name, p.user_id limit lim) c), '[]'::jsonb);
end $$;

-- Asks both people, with a line saying why. A recent "no" is still respected without a word to the introducer.
drop function public.introduce(uuid, uuid);
create function public.introduce(p_user uuid, p_other uuid, p_why text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); a uuid := least(p_user, p_other); b uuid := greatest(p_user, p_other); found_id uuid;
  reason text := regexp_replace(btrim(coalesce(p_why, '')), '\s+', ' ', 'g');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or p_other is null or p_user = p_other or uid in (p_user, p_other)
    then raise exception 'Choose two other people to introduce.'; end if;
  if length(reason) > 140 then raise exception 'Use up to 140 characters to say why.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('introduce:' || uid::text, 0));
  if not bubble_private.can_message(uid, p_user) or not bubble_private.can_message(uid, p_other)
    then raise exception 'You can only introduce people you’re connected with.'; end if;
  if bubble_private.is_blocked(p_user, p_other) then raise exception 'You can’t introduce these two people.'; end if;
  if bubble_private.introduced(p_user, p_other) then raise exception 'They’re already connected.'; end if;

  update bubble_private.introductions set status = 'expired', decided_at = now()
    where user_a = a and user_b = b and status = 'pending' and expires_at <= now();
  select id into found_id from bubble_private.introductions where user_a = a and user_b = b and status = 'pending';
  if found_id is not null then return jsonb_build_object('id', found_id, 'status', 'pending'); end if;
  -- A recent "no" is respected without telling the introducer.
  if exists (select from bubble_private.introductions where user_a = a and user_b = b and status = 'declined'
      and decided_at > now() - interval '30 days')
    then return jsonb_build_object('id', null, 'status', 'pending'); end if;
  if (select count(*) from bubble_private.introductions
      where introducer_id = uid and status = 'pending' and expires_at > now()) >= 10
    then raise exception 'You have too many pending introductions. Wait for some to be answered.'; end if;

  insert into bubble_private.introductions (introducer_id, user_a, user_b, why) values (uid, a, b, reason) returning id into found_id;
  perform bubble_private.signal_user(a, 'introductions');
  perform bubble_private.signal_user(b, 'introductions');
  perform bubble_private.notify(a, 'introduction', 'introduction:' || found_id, null, false, null, uid, null, null, null, null, null);
  perform bubble_private.notify(b, 'introduction', 'introduction:' || found_id, null, false, null, uid, null, null, null, null, null);
  return jsonb_build_object('id', found_id, 'status', 'pending');
end $$;

create or replace function public.list_introductions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'createdAt', i.created_at, 'expiresAt', i.expires_at,
      'why', i.why,
      'introducedBy', jsonb_build_object('userId', ip.user_id, 'displayName', ip.display_name),
      'person', jsonb_build_object('userId', op.user_id, 'displayName', op.display_name))
      order by i.created_at desc, i.id desc)
    from bubble_private.introductions i
    join bubble_private.profiles ip on ip.user_id = i.introducer_id
    join bubble_private.profiles op on op.user_id = case when i.user_a = uid then i.user_b else i.user_a end
    where uid in (i.user_a, i.user_b) and i.status = 'pending' and i.expires_at > now()
      and case when i.user_a = uid then i.a_response else i.b_response end is null
      and not bubble_private.is_blocked(uid, op.user_id)
      and not bubble_private.introduced(uid, op.user_id)), '[]'::jsonb);
end $$;

create or replace function public.respond_to_introduction(p_introduction uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); intro bubble_private.introductions; other uuid; mine text; theirs text;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_accept is null then raise exception 'Choose accept or decline.'; end if;
  select * into intro from bubble_private.introductions where id = p_introduction and uid in (user_a, user_b) for update;
  if not found or intro.status <> 'pending' or intro.expires_at <= now()
    then raise exception 'That introduction is no longer available.'; end if;
  other := case when intro.user_a = uid then intro.user_b else intro.user_a end;
  if bubble_private.is_blocked(uid, other) then raise exception 'That introduction is no longer available.'; end if;
  mine := case when intro.user_a = uid then intro.a_response else intro.b_response end;
  theirs := case when intro.user_a = uid then intro.b_response else intro.a_response end;
  if mine is not null then return jsonb_build_object('id', intro.id, 'status', intro.status, 'connected', false); end if;

  if not p_accept then
    update bubble_private.introductions
      set a_response = case when user_a = uid then 'declined' else a_response end,
          b_response = case when user_b = uid then 'declined' else b_response end,
          status = 'declined', decided_at = now()
      where id = intro.id;
  elsif theirs = 'accepted' then
    update bubble_private.introductions
      set a_response = 'accepted', b_response = 'accepted', status = 'connected', decided_at = now()
      where id = intro.id;
    insert into bubble_private.connections (user_a, user_b, introduced_by) values (intro.user_a, intro.user_b, intro.introducer_id)
      on conflict do nothing;
  else
    update bubble_private.introductions
      set a_response = case when user_a = uid then 'accepted' else a_response end,
          b_response = case when user_b = uid then 'accepted' else b_response end
      where id = intro.id;
  end if;

  perform bubble_private.signal_user(uid, 'introductions');
  perform bubble_private.signal_user(other, 'introductions');
  if p_accept and theirs = 'accepted' then
    perform bubble_private.signal_user(uid, 'dm');
    perform bubble_private.signal_user(other, 'dm');
    perform bubble_private.signal_user(intro.introducer_id, 'introductions');
    -- The other person has been waiting on this, and the introducer hears only good news.
    perform bubble_private.notify(other, 'connected', 'connected:' || intro.id, null, false, null, uid, null, null, null, null, null);
    perform bubble_private.notify(intro.introducer_id, 'matched', 'matched:' || intro.id, null, false, null, uid, null, null, null,
      null, null, (select display_name from bubble_private.profiles where user_id = other));
  end if;
  return jsonb_build_object('id', intro.id,
    'status', case when not p_accept then 'declined' when theirs = 'accepted' then 'connected' else 'pending' end,
    'connected', coalesce(p_accept and theirs = 'accepted', false));
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;
revoke all on function public.set_cohost(uuid, uuid, boolean), public.say_to_guests(uuid, text),
  public.add_house_need(uuid, text, uuid), public.remove_house_need(uuid), public.claim_house_need(uuid, boolean),
  public.open_door(uuid, text), public.last_call(uuid), public.arrive(uuid, boolean), public.set_guest_note(uuid, text),
  public.thank_host(uuid, text), public.list_hosted(integer), public.introduce(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.set_cohost(uuid, uuid, boolean), public.say_to_guests(uuid, text),
  public.add_house_need(uuid, text, uuid), public.remove_house_need(uuid), public.claim_house_need(uuid, boolean),
  public.open_door(uuid, text), public.last_call(uuid), public.arrive(uuid, boolean), public.set_guest_note(uuid, text),
  public.thank_host(uuid, text), public.list_hosted(integer), public.introduce(uuid, uuid, text)
  to authenticated;
commit;
