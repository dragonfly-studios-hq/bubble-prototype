begin;

-- Titles, Sunday's results and Lore.
--
-- Titles: a handful per bubble, each held by one person at a time and earned by what the group does together. Half are
-- flattering and half are a joke. They change hands once a week, on Sunday at seven in the bubble's own time zone, and
-- never in between. Whoever holds one keeps it on a tie. Hosts can rename or drop any of them, and anyone can turn
-- down a title for themselves.
--
-- Seasons: eight weeks, then every title is up for grabs again. A week the group got together is marked; one it didn't
-- stays blank. Nothing is taken away for missing one.
--
-- Results are worked out the first time anyone looks after seven, or within five minutes where pg_cron runs, and are
-- never worked out twice. A week in which nothing happened tells nobody.
--
-- Lore: things worth keeping. A message or its photos, or a line somebody writes down. The whole bubble can read it,
-- people who joined later included. Deleting the message takes its Lore with it.

-- Tables -------------------------------------------------------------------------------------------------------

-- The Sunday the first season started. Weeks are counted from seven that evening.
alter table bubble_private.bubbles add column season_anchor date check (extract(dow from season_anchor) = 0);

create table bubble_private.title_kinds (
  key text primary key,
  position smallint not null unique,
  -- What it takes to hold it at all.
  needs smallint not null
);
create table bubble_private.title_settings (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  key text not null references bubble_private.title_kinds,
  name text check (length(name) between 1 and 24),
  active boolean not null default true,
  primary key (bubble_id, key)
);
-- Someone who would rather not hold a title.
create table bubble_private.title_passes (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  key text not null references bubble_private.title_kinds,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  primary key (bubble_id, key, user_id)
);
create index on bubble_private.title_passes (user_id);

-- week counts from 1: the results at the end of the bubble's first week, and so on across seasons.
create table bubble_private.sundays (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  week integer not null check (week >= 1),
  settled_at timestamptz not null default clock_timestamp(),
  primary key (bubble_id, week)
);
create table bubble_private.title_holders (
  bubble_id uuid not null,
  week integer not null,
  key text not null references bubble_private.title_kinds,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  n integer not null,
  primary key (bubble_id, week, key),
  foreign key (bubble_id, week) references bubble_private.sundays on delete cascade
);
create index on bubble_private.title_holders (user_id);
create table bubble_private.sunday_reads (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  week integer not null,
  primary key (bubble_id, user_id)
);
create index on bubble_private.sunday_reads (user_id);

-- Either a message, whose words and photos are read from the message itself, or a line somebody wrote down.
create table bubble_private.lore (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  chat_message_id uuid unique references bubble_private.chat_messages on delete cascade,
  body text check (length(btrim(body)) between 1 and 280),
  said_by uuid references bubble_private.profiles(user_id) on delete cascade,
  context text not null default '' check (length(context) <= 120),
  added_by uuid references bubble_private.profiles(user_id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  check ((chat_message_id is null) <> (body is null))
);
create index on bubble_private.lore (bubble_id, created_at desc, id desc);
create index on bubble_private.lore (said_by) where said_by is not null;
create index on bubble_private.lore (added_by) where added_by is not null;

alter table bubble_private.title_kinds enable row level security;
alter table bubble_private.title_settings enable row level security;
alter table bubble_private.title_passes enable row level security;
alter table bubble_private.sundays enable row level security;
alter table bubble_private.title_holders enable row level security;
alter table bubble_private.sunday_reads enable row level security;
alter table bubble_private.lore enable row level security;
revoke all on bubble_private.title_kinds, bubble_private.title_settings, bubble_private.title_passes, bubble_private.sundays,
  bubble_private.title_holders, bubble_private.sunday_reads, bubble_private.lore from public, anon, authenticated;

insert into bubble_private.title_kinds (key, position, needs) values
  ('host', 1, 1), ('around', 2, 2), ('taste', 3, 3), ('talk', 4, 2), ('late', 5, 2), ('maybe', 6, 2);

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat',
    'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore'));

-- Weeks and seasons ----------------------------------------------------------------------------------------------------

-- Seven in the evening, bubble time, on the Sunday that many weeks after the first.
create function bubble_private.sunday_at(p_bubble uuid, p_week integer) returns timestamptz
language sql stable set search_path = '' as $$
  select (b.season_anchor + 7 * p_week + time '19:00') at time zone coalesce(b.question_zone, 'UTC')
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

-- How many whole weeks have gone by, which is also the number of the latest results.
create function bubble_private.weeks_done(p_bubble uuid) returns integer
language sql stable set search_path = '' as $$
  select floor(extract(epoch from (now() at time zone coalesce(b.question_zone, 'UTC')) - (b.season_anchor + time '19:00')) / 604800)::integer
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

-- The season starts on the Sunday before anyone first looks. p_zone is that phone's time zone, used only if the bubble
-- hasn't got one yet.
create function bubble_private.ensure_season(p_bubble uuid, p_zone text) returns void
language plpgsql set search_path = '' as $$
begin
  if p_zone is not null and exists (select from bubble_private.bubbles b where b.id = p_bubble and b.question_zone is null)
      and exists (select from pg_timezone_names z where z.name = p_zone) then
    update bubble_private.bubbles set question_zone = p_zone where id = p_bubble and question_zone is null;
  end if;
  update bubble_private.bubbles b set season_anchor = x.day - extract(dow from x.day)::integer
    from (select ((now() at time zone coalesce(c.question_zone, 'UTC')) - interval '19 hours')::date as day
      from bubble_private.bubbles c where c.id = p_bubble) x
    where b.id = p_bubble and b.season_anchor is null;
end $$;

-- Every time the group really got together: a confirmed plan that has started, with at least two people at it. Who was
-- there comes from the door; where nobody tapped "I'm here", from who said yes.
create function bubble_private.gatherings(p_bubble uuid, p_from timestamptz, p_to timestamptz)
returns table (id uuid, starts_at timestamptz, due_at timestamptz, hosts uuid[], people uuid[])
language sql stable set search_path = '' as $$
  select g.* from (
    select o.id, o.starts_at, greatest(o.starts_at, d.opened_at), h.hosts,
      array(select unnest(h.hosts) union
        select a.user_id from bubble_private.event_arrivals a where a.occurrence_id = o.id
        union select r.user_id from bubble_private.rsvps r where r.occurrence_id = o.id and r.response = 'yes'
          and not exists (select from bubble_private.event_arrivals a where a.occurrence_id = o.id)) as people
    from bubble_private.event_occurrences o
    left join bubble_private.event_doors d on d.occurrence_id = o.id
    cross join lateral (select array(select o.organizer_id union
      select c.user_id from bubble_private.event_cohosts c where c.occurrence_id = o.id) as hosts) h
    where o.bubble_id = p_bubble and o.status = 'confirmed' and o.starts_at >= p_from and o.starts_at < p_to
      and o.starts_at <= now()) g(id, starts_at, due_at, hosts, people)
  where cardinality(g.people) >= 2;
$$;

-- Eight answers for a season's weeks: true if the group got together, false if not, null if there is still time.
create function bubble_private.season_marks(p_bubble uuid, p_season integer) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_agg(case
      when exists (select from bubble_private.gatherings(p_bubble, bubble_private.sunday_at(p_bubble, w - 1), bubble_private.sunday_at(p_bubble, w))) then true
      when bubble_private.sunday_at(p_bubble, w) <= now() then false end order by w)
  from generate_series((p_season - 1) * 8 + 1, p_season * 8) w;
$$;

-- Titles ---------------------------------------------------------------------------------------------------------------

-- Everyone's count for every title between two moments, and when they got there, which settles a tie.
create function bubble_private.title_scores(p_bubble uuid, p_from timestamptz, p_to timestamptz)
returns table (key text, user_id uuid, n integer, reached timestamptz)
language sql stable set search_path = '' as $$
  with nights as materialized (select * from bubble_private.gatherings(p_bubble, p_from, p_to)),
  counted as (
    select 'host' as key, u.user_id, g.starts_at as at from nights g, unnest(g.hosts) u(user_id)
    union all
    select 'around', u.user_id, g.starts_at from nights g, unnest(g.people) u(user_id)
    union all
    -- A quarter of an hour after the door opened is still on time.
    select 'late', a.user_id, a.arrived_at from nights g join bubble_private.event_arrivals a on a.occurrence_id = g.id
      where a.arrived_at > g.due_at + interval '15 minutes' and a.user_id <> all (g.hosts)
    union all
    select 'maybe', r.user_id, o.starts_at from bubble_private.event_occurrences o join bubble_private.rsvps r on r.occurrence_id = o.id
      where o.bubble_id = p_bubble and o.status = 'confirmed' and r.response = 'maybe' and o.starts_at >= p_from
        and o.starts_at < p_to and o.starts_at <= now()
    union all
    -- Picking your own addition doesn't count.
    select 'taste', i.added_by, k.picked_at from bubble_private.list_picks k join bubble_private.list_items i on i.id = k.winner_id
      where k.bubble_id = p_bubble and k.user_id <> i.added_by and k.picked_at >= p_from and k.picked_at < p_to
    union all
    -- Only once the day is over, so today's answers stay hidden. Naming yourself doesn't count.
    select 'talk', x.chosen_user, x.closed from (
        select a.chosen_user, (q.day + 1 + time '05:00') at time zone coalesce(b.question_zone, 'UTC') as closed
        from bubble_private.questions q join bubble_private.bubbles b on b.id = q.bubble_id
        join bubble_private.question_answers a on a.question_id = q.id
        where q.bubble_id = p_bubble and q.kind = 'who' and q.day is not null and a.chosen_user <> a.user_id) x
      where x.closed >= p_from and x.closed < p_to and x.closed <= now())
  select c.key, c.user_id, count(*)::integer, max(c.at)
  from counted c
  where bubble_private.is_active_member(p_bubble, c.user_id)
    and not exists (select from bubble_private.title_passes p where p.bubble_id = p_bubble and p.key = c.key and p.user_id = c.user_id)
    and not exists (select from bubble_private.title_settings s where s.bubble_id = p_bubble and s.key = c.key and not s.active)
  group by c.key, c.user_id;
$$;

-- A title as people see it after some week's results: who holds it, and who they took it from.
create function bubble_private.titles_json(p_bubble uuid, p_week integer) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', k.key, 'name', s.name, 'holder', bubble_private.person_json(h.user_id),
      'count', h.n, 'from', case when was.user_id <> h.user_id then bubble_private.person_json(was.user_id) end,
      'moved', was.user_id is distinct from h.user_id) order by k.position), '[]'::jsonb)
  from bubble_private.title_holders h
  join bubble_private.title_kinds k on k.key = h.key
  left join bubble_private.title_settings s on s.bubble_id = h.bubble_id and s.key = h.key
  -- The first results of a season take nothing from anyone.
  left join bubble_private.title_holders was on was.bubble_id = h.bubble_id and was.key = h.key and was.week = h.week - 1 and (h.week - 1) % 8 <> 0
  where h.bubble_id = p_bubble and h.week = p_week and coalesce(s.active, true)
    and bubble_private.is_active_member(p_bubble, h.user_id)
    and not exists (select from bubble_private.title_passes p where p.bubble_id = p_bubble and p.key = h.key and p.user_id = h.user_id);
$$;

create function bubble_private.season_json(p_bubble uuid, p_season integer) returns jsonb
language sql stable set search_path = '' as $$
  with span as (select bubble_private.sunday_at(p_bubble, (p_season - 1) * 8) as starts, bubble_private.sunday_at(p_bubble, p_season * 8) as ends)
  select jsonb_build_object('number', p_season, 'from', span.starts, 'to', span.ends,
    'marks', bubble_private.season_marks(p_bubble, p_season),
    'gatherings', (select count(*) from bubble_private.gatherings(p_bubble, span.starts, span.ends)),
    'photos', (select count(*) from bubble_private.media_objects m join bubble_private.attachments a on a.media_id = m.id
      where m.bubble_id = p_bubble and a.cover_bubble_id is null and m.content_type like 'image/%'
        and m.created_at >= span.starts and m.created_at < span.ends),
    'titles', bubble_private.titles_json(p_bubble, p_season * 8))
  from span;
$$;

create function bubble_private.sunday_json(p_bubble uuid, p_week integer, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('bubbleId', p_bubble, 'week', p_week, 'at', bubble_private.sunday_at(p_bubble, p_week),
    'season', (p_week - 1) / 8 + 1, 'number', (p_week - 1) % 8 + 1,
    'gatherings', (select count(*) from bubble_private.gatherings(p_bubble, bubble_private.sunday_at(p_bubble, p_week - 1), bubble_private.sunday_at(p_bubble, p_week))),
    'marks', bubble_private.season_marks(p_bubble, (p_week - 1) / 8 + 1),
    'titles', bubble_private.titles_json(p_bubble, p_week),
    'seen', exists (select from bubble_private.sunday_reads r where r.bubble_id = p_bubble and r.user_id = p_viewer and r.week >= p_week));
$$;

-- Whether a week has anything in it to tell people about.
create function bubble_private.sunday_worth_telling(p_bubble uuid, p_week integer) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from jsonb_array_elements(bubble_private.titles_json(p_bubble, p_week)) t where (t ->> 'moved')::boolean)
    or exists (select from bubble_private.gatherings(p_bubble, bubble_private.sunday_at(p_bubble, p_week - 1), bubble_private.sunday_at(p_bubble, p_week)))
    or p_week % 8 = 0 and bubble_private.season_marks(p_bubble, p_week / 8) @> '[true]'::jsonb;
$$;

-- Works out any results that are due, oldest first, and tells people about the latest if it is still fresh. Settled
-- weeks are never touched again, so running it twice changes nothing.
create function bubble_private.settle(p_bubble uuid, p_zone text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare due integer; done integer; w integer; target uuid;
begin
  perform bubble_private.ensure_season(p_bubble, p_zone);
  due := bubble_private.weeks_done(p_bubble);
  if exists (select from bubble_private.sundays s where s.bubble_id = p_bubble and s.week >= due) or due < 1 then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('sunday:' || p_bubble, 0));
  select coalesce(max(s.week), 0) into done from bubble_private.sundays s where s.bubble_id = p_bubble;
  for w in done + 1 .. due loop
    insert into bubble_private.sundays (bubble_id, week) values (p_bubble, w);
    insert into bubble_private.title_holders (bubble_id, week, key, user_id, n)
      select distinct on (x.key) p_bubble, w, x.key, x.user_id, x.n
      from bubble_private.title_scores(p_bubble, bubble_private.sunday_at(p_bubble, (w - 1) / 8 * 8), bubble_private.sunday_at(p_bubble, w)) x
      join bubble_private.title_kinds k on k.key = x.key and x.n >= k.needs
      left join bubble_private.title_holders was on was.bubble_id = p_bubble and was.week = w - 1 and was.key = x.key
        and was.user_id = x.user_id and (w - 1) % 8 <> 0
      order by x.key, x.n desc, was.user_id is null, x.reached, x.user_id;
  end loop;
  if done >= due then return; end if;
  perform bubble_private.signal_bubble(p_bubble, 'titles');
  if bubble_private.sunday_at(p_bubble, due) > now() - interval '24 hours' and bubble_private.sunday_worth_telling(p_bubble, due) then
    for target in select m.user_id from bubble_private.members m
        where m.bubble_id = p_bubble and m.status = 'active' and m.joined_at < bubble_private.sunday_at(p_bubble, due) loop
      -- However many bubbles someone is in, their phone buzzes once.
      perform bubble_private.notify(target, 'sunday', 'sunday:' || p_bubble || ':' || due,
        case when not bubble_private.is_muted(target, p_bubble) then 'sunday:' || bubble_private.sunday_at(p_bubble, due)::date end,
        false, p_bubble, null, null, null, null, null, null);
    end loop;
  end if;
end $$;

-- Every bubble whose results are due. One that fails doesn't hold up the rest.
create function bubble_private.settle_sundays() returns integer
language plpgsql security definer set search_path = '' as $$
declare b uuid; made integer := 0;
begin
  for b in select x.id from bubble_private.bubbles x where x.status = 'active' and x.season_anchor is not null
      and bubble_private.weeks_done(x.id) > coalesce((select max(s.week) from bubble_private.sundays s where s.bubble_id = x.id), 0) loop
    begin
      perform bubble_private.settle(b);
      made := made + 1;
    exception when others then raise warning 'Sunday results for % failed: %', b, sqlerrm;
    end;
  end loop;
  return made;
end $$;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-sunday-results', '*/5 * * * *', 'select bubble_private.settle_sundays()');
  end if;
end $$;

-- Client RPCs: titles ------------------------------------------------------------------------------------------------

-- Everything on a bubble's titles page. standings are live; holders only change on Sunday.
create function public.get_titles(p_bubble uuid, p_zone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); done integer; season integer; held jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  perform bubble_private.settle(p_bubble, p_zone);
  done := bubble_private.weeks_done(p_bubble);
  season := done / 8 + 1;
  held := case when done % 8 = 0 then '[]'::jsonb else bubble_private.titles_json(p_bubble, done) end;
  return jsonb_build_object(
    'season', jsonb_build_object('number', season, 'week', done % 8 + 1, 'marks', bubble_private.season_marks(p_bubble, season)),
    'nextAt', bubble_private.sunday_at(p_bubble, done + 1),
    'last', case when done >= 1 and bubble_private.sunday_worth_telling(p_bubble, done) then done end,
    'titles', (with scores as materialized (select * from bubble_private.title_scores(p_bubble, bubble_private.sunday_at(p_bubble, (season - 1) * 8), 'infinity'))
      select jsonb_agg(jsonb_build_object('key', k.key, 'name', s.name, 'active', coalesce(s.active, true), 'needs', k.needs,
        'holder', (select h -> 'holder' from jsonb_array_elements(held) h where h ->> 'key' = k.key),
        'passed', exists (select from bubble_private.title_passes p where p.bubble_id = p_bubble and p.key = k.key and p.user_id = uid),
        'standings', coalesce((select jsonb_agg(bubble_private.person_json(x.user_id) || jsonb_build_object('count', x.n) order by x.n desc, x.reached, x.user_id)
          from scores x where x.key = k.key), '[]'::jsonb)) order by k.position)
      from bubble_private.title_kinds k left join bubble_private.title_settings s on s.bubble_id = p_bubble and s.key = k.key));
end $$;

-- Hosts name a title or drop it. An empty name goes back to the usual one.
create function public.set_title(p_bubble uuid, p_key text, p_name text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare new_name text := nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can change titles.'; end if;
  if not exists (select from bubble_private.title_kinds k where k.key = p_key) then raise exception 'Choose a title.'; end if;
  if length(new_name) > 24 then raise exception 'Use up to 24 characters for a title.'; end if;
  if p_active is null then raise exception 'Choose on or off.'; end if;
  insert into bubble_private.title_settings (bubble_id, key, name, active) values (p_bubble, p_key, new_name, p_active)
    on conflict (bubble_id, key) do update set name = excluded.name, active = excluded.active;
  perform bubble_private.signal_bubble(p_bubble, 'titles');
end $$;

-- "Not me", or changing your mind. Handing one back leaves it empty until Sunday.
create function public.pass_title(p_bubble uuid, p_key text, p_pass boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if not exists (select from bubble_private.title_kinds k where k.key = p_key) then raise exception 'Choose a title.'; end if;
  if p_pass then
    insert into bubble_private.title_passes (bubble_id, key, user_id) values (p_bubble, p_key, auth.uid()) on conflict do nothing;
  else
    delete from bubble_private.title_passes where bubble_id = p_bubble and key = p_key and user_id = auth.uid();
  end if;
  perform bubble_private.signal_bubble(p_bubble, 'titles');
end $$;

-- Sunday's results you haven't opened yet, for Home. They stay up for two days.
create function public.list_sundays(p_zone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m record; w integer; result jsonb := '[]'::jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  for m in select x.bubble_id, x.joined_at from bubble_private.members x join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
      where x.user_id = uid and x.status = 'active' order by x.bubble_id loop
    perform bubble_private.settle(m.bubble_id, p_zone);
    w := bubble_private.weeks_done(m.bubble_id);
    continue when w < 1 or bubble_private.sunday_at(m.bubble_id, w) < greatest(m.joined_at, now() - interval '48 hours')
      or exists (select from bubble_private.sunday_reads r where r.bubble_id = m.bubble_id and r.user_id = uid and r.week >= w)
      or not bubble_private.sunday_worth_telling(m.bubble_id, w);
    result := result || bubble_private.sunday_json(m.bubble_id, w, uid);
  end loop;
  return result;
end $$;

-- The latest results in one bubble, or null before there are any. Opening them marks them as seen.
create function public.get_sunday(p_bubble uuid, p_zone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); w integer; result jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  perform bubble_private.settle(p_bubble, p_zone);
  w := bubble_private.weeks_done(p_bubble);
  if w < 1 then return null; end if;
  result := bubble_private.sunday_json(p_bubble, w, uid);
  insert into bubble_private.sunday_reads (bubble_id, user_id, week) values (p_bubble, uid, w)
    on conflict (bubble_id, user_id) do update set week = greatest(bubble_private.sunday_reads.week, excluded.week);
  update bubble_private.notifications n set read_at = now()
    where n.user_id = uid and n.kind = 'sunday' and n.bubble_id = p_bubble and n.read_at is null;
  if found then perform bubble_private.signal_user(uid, 'notifications'); end if;
  return result;
end $$;

-- Finished seasons, newest first. One in which the group never got together leaves no page behind.
create function public.list_seasons(p_bubble uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  perform bubble_private.settle(p_bubble);
  return coalesce((select jsonb_agg(x.j order by x.n desc) from (
      select n, bubble_private.season_json(p_bubble, n) j from generate_series(1, bubble_private.weeks_done(p_bubble) / 8) n) x
    where x.j -> 'marks' @> '[true]'::jsonb), '[]'::jsonb);
end $$;

-- Lore -----------------------------------------------------------------------------------------------------------------

-- Unlike the chat, Lore is for everyone in the bubble now, whenever they joined. Blocks still apply.
create function bubble_private.can_see_lore(l bubble_private.lore, p_viewer uuid) returns boolean
language sql stable set search_path = '' as $$
  select bubble_private.is_active_member(l.bubble_id, p_viewer)
    and not coalesce(bubble_private.is_blocked(p_viewer, l.added_by), false)
    and not coalesce(bubble_private.is_blocked(p_viewer, l.said_by), false)
    and exists (select from bubble_private.bubbles b where b.id = l.bubble_id and b.status = 'active');
$$;

-- Whoever kept it, whoever said it, or a host.
create function bubble_private.can_remove_lore(l bubble_private.lore, p_viewer uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(p_viewer in (l.added_by, l.said_by), false) or bubble_private.is_admin(l.bubble_id, p_viewer);
$$;

create function bubble_private.lore_json(l bubble_private.lore, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'bubbleId', l.bubble_id, 'text', coalesce(l.body, c.body), 'context', l.context,
    'saidBy', bubble_private.person_json(l.said_by), 'addedBy', bubble_private.person_json(l.added_by),
    'saidAt', c.created_at, 'createdAt', l.created_at, 'canRemove', bubble_private.can_remove_lore(l, p_viewer),
    'attachments', coalesce((select jsonb_agg(bubble_private.media_json(m) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
      where t.chat_message_id = l.chat_message_id), '[]'::jsonb))
  from (select 1) one left join bubble_private.chat_messages c on c.id = l.chat_message_id;
$$;

create function bubble_private.lore_line(p_context text) returns text
language plpgsql immutable set search_path = '' as $$
declare line text := regexp_replace(btrim(coalesce(p_context, '')), '\s+', ' ', 'g');
begin
  if length(line) > 120 then raise exception 'Use up to 120 characters for the story.'; end if;
  return line;
end $$;

create function bubble_private.lore_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.said_by <> new.added_by and not bubble_private.is_blocked(new.said_by, new.added_by) then
    perform bubble_private.notify(new.said_by, 'lore', 'lore:' || new.id, 'lore:' || current_date, false, new.bubble_id, new.added_by,
      null, null, null, null, null, new.id::text);
  end if;
  perform bubble_private.signal_bubble(case when tg_op = 'DELETE' then old.bubble_id else new.bubble_id end, 'lore');
  return null;
end $$;
create trigger lore_changed after insert or delete on bubble_private.lore
  for each row execute function bubble_private.lore_changed();

-- Keeps a message for good. Keeping one that is already Lore returns it as it is.
create function public.keep_as_lore(p_message uuid, p_context text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); msg bubble_private.chat_messages; l bubble_private.lore; line text := bubble_private.lore_line(p_context);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  msg := bubble_private.require_chat_message(p_message);
  insert into bubble_private.lore (bubble_id, chat_message_id, said_by, context, added_by)
    values (msg.bubble_id, msg.id, msg.sender_id, line, uid) on conflict (chat_message_id) do nothing;
  select * into l from bubble_private.lore x where x.chat_message_id = p_message;
  if not bubble_private.can_see_lore(l, uid) then raise exception 'Message not found.'; end if;
  return bubble_private.lore_json(l, uid);
end $$;

-- A line nobody typed at the time. p_said_by is whoever said it, if anyone did.
create function public.write_lore(p_bubble uuid, p_text text, p_said_by uuid, p_context text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; l bubble_private.lore; output jsonb; words text := btrim(coalesce(p_text, ''));
  line text := bubble_private.lore_line(p_context);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(words) not between 1 and 280 then raise exception 'Use 1–280 characters for Lore.'; end if;
  if p_said_by is not null and (not bubble_private.is_active_member(p_bubble, p_said_by) or bubble_private.is_blocked(uid, p_said_by)) then
    raise exception 'Choose someone in this bubble.'; end if;
  select * into claim from bubble_private.claim_request('write_lore', p_request,
    jsonb_build_object('bubble', p_bubble, 'text', words, 'saidBy', p_said_by, 'context', line));
  if claim.replay then return claim.stored; end if;
  insert into bubble_private.lore (bubble_id, body, said_by, context, added_by) values (p_bubble, words, p_said_by, line, uid) returning * into l;
  output := bubble_private.lore_json(l, uid);
  update bubble_private.request_keys set result = output where actor = uid and operation = 'write_lore' and request_id = p_request;
  return output;
end $$;

create function public.remove_lore(p_lore uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l bubble_private.lore;
begin
  perform bubble_private.verified_email();
  select * into l from bubble_private.lore x where x.id = p_lore;
  if l.id is null or not bubble_private.can_see_lore(l, auth.uid()) then raise exception 'Lore not found.'; end if;
  if not bubble_private.can_remove_lore(l, auth.uid()) then
    raise exception 'Only a bubble admin, whoever kept it or whoever said it can remove Lore.'; end if;
  delete from bubble_private.lore where id = p_lore;
end $$;

-- A bubble's Lore, newest first.
create function public.list_lore(p_bubble uuid, p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); found_rows bubble_private.lore[]; more boolean;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Use a cursor from the previous page.'; end if;
  found_rows := array(select l from bubble_private.lore l
    where l.bubble_id = p_bubble and bubble_private.can_see_lore(l, uid)
      and (p_before_at is null or (l.created_at, l.id) < (p_before_at, p_before_id))
    order by l.created_at desc, l.id desc limit lim + 1);
  more := cardinality(found_rows) > lim;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(bubble_private.lore_json(row(u.id, u.bubble_id, u.chat_message_id, u.body, u.said_by, u.context, u.added_by, u.created_at)::bubble_private.lore, uid)
        order by u.created_at desc, u.id desc) from unnest(found_rows[1:lim]) u), '[]'::jsonb),
    'nextCursor', case when more then jsonb_build_object('createdAt', (found_rows[lim]).created_at, 'id', (found_rows[lim]).id) end);
end $$;

-- Same as before, with Lore added --------------------------------------------------------------------------------------

create or replace function bubble_private.chat_message_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'bubbleId', c.bubble_id, 'seq', c.seq, 'senderId', c.sender_id,
    'senderName', pr.display_name, 'body', c.body, 'createdAt', c.created_at,
    'lore', exists (select from bubble_private.lore l where l.chat_message_id = c.id),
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
$$;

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
    when 'sunday' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'lore' then exists (select from bubble_private.lore l where l.id::text = n.detail and bubble_private.can_see_lore(l, n.user_id))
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
        when 'sunday' then 'Sunday’s results are in.'
        when 'lore' then 'Something you said is Lore now.'
        when 'event_created' then 'A new get-together was planned.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind in ('chat', 'sunday', 'lore') then n.bubble_id end,
        'eventId', case when n.kind in ('cohost', 'host_said', 'door_open', 'arrived', 'thanks') then n.event_id end)));
  end loop;
  return result;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;
revoke all on function public.get_titles(uuid, text),
  public.set_title(uuid, text, text, boolean),
  public.pass_title(uuid, text, boolean),
  public.list_sundays(text),
  public.get_sunday(uuid, text),
  public.list_seasons(uuid),
  public.keep_as_lore(uuid, text),
  public.write_lore(uuid, text, uuid, text, uuid),
  public.remove_lore(uuid),
  public.list_lore(uuid, timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.get_titles(uuid, text),
  public.set_title(uuid, text, text, boolean),
  public.pass_title(uuid, text, boolean),
  public.list_sundays(text),
  public.get_sunday(uuid, text),
  public.list_seasons(uuid),
  public.keep_as_lore(uuid, text),
  public.write_lore(uuid, text, uuid, text, uuid),
  public.remove_lore(uuid),
  public.list_lore(uuid, timestamptz, uuid, integer)
  to authenticated;
commit;
