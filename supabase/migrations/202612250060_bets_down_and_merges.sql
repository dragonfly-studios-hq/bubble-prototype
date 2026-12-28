begin;

-- Friendly bets, "Down tonight?" and Merge.
--
-- Bets: somebody calls it in the chat, everyone picks a side, and there is never any money. A bet is a chat message, so
-- blocking, reporting and deleting work as they do for any other. Whoever called it is on yes. Sides stay open until the
-- time the caller chose, or until somebody says how it ended. A bet settles when someone who lost agrees, or a day after
-- the winners say so if nobody objects. If they disagree it stays open until somebody gives in or both sides call it off.
-- Being right against somebody counts towards a title, the Oracle.
--
-- Down tonight: say you are free without telling anyone. Nobody learns of it unless they are down too, in the same
-- bubble, on the same night. It is forgotten at five in the morning.
--
-- Merge: two bubbles become one for a night. A host asks a friend, who picks which of their own bubbles to bring. Each
-- person in either bubble then chooses for themselves whether to come. The merged bubble is a real one, with its own chat
-- and plans, until it pops at noon the day after. What's left is a page with the photos, for those who were there, and a
-- week to say who they clicked with. Two people who pick each other stay connected; nobody hears about anything else.

-- Tables -------------------------------------------------------------------------------------------------------

create table bubble_private.bets (
  message_id uuid primary key references bubble_private.chat_messages on delete cascade,
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  stake text not null default '' check (length(stake) <= 80),
  closes_at timestamptz not null,
  -- What one side says happened, waiting for the other to agree.
  said text check (said in ('yes', 'no', 'off')),
  said_by uuid references bubble_private.profiles(user_id) on delete set null,
  said_at timestamptz,
  disputed boolean not null default false,
  result text check (result in ('yes', 'no', 'off')),
  settled_at timestamptz,
  check ((said is null) = (said_at is null)),
  check ((result is null) = (settled_at is null))
);
create index on bubble_private.bets (bubble_id);
create index on bubble_private.bets (said_by) where said_by is not null;
create table bubble_private.bet_sides (
  message_id uuid not null references bubble_private.bets on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  side text not null check (side in ('yes', 'no')),
  picked_at timestamptz not null default clock_timestamp(),
  primary key (message_id, user_id)
);
create index on bubble_private.bet_sides (user_id);

create table bubble_private.downs (
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  night date not null,
  at timestamptz not null default clock_timestamp(),
  primary key (bubble_id, user_id)
);
create index on bubble_private.downs (user_id);

-- A merged bubble pops instead of closing: gone from everyone's bubbles, but its photos can still be opened.
alter table bubble_private.bubbles drop constraint bubbles_status_check;
alter table bubble_private.bubbles add constraint bubbles_status_check check (status in ('active', 'closed', 'popped'));

create table bubble_private.merge_asks (
  id uuid primary key default gen_random_uuid(),
  from_bubble uuid not null references bubble_private.bubbles on delete cascade,
  asked_by uuid not null references bubble_private.profiles(user_id) on delete cascade,
  asked_user uuid not null references bubble_private.profiles(user_id) on delete cascade,
  night date not null,
  zone text not null,
  words text not null default '' check (length(words) <= 140),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  check (asked_by <> asked_user)
);
create unique index on bubble_private.merge_asks (from_bubble, asked_user) where status = 'pending';
create index on bubble_private.merge_asks (asked_user) where status = 'pending';
create index on bubble_private.merge_asks (asked_by);

-- The names are kept as they were that night.
create table bubble_private.merges (
  bubble_id uuid primary key references bubble_private.bubbles on delete cascade,
  first_bubble uuid references bubble_private.bubbles on delete set null,
  second_bubble uuid references bubble_private.bubbles on delete set null,
  first_name text not null,
  second_name text not null,
  night date not null,
  pops_at timestamptz not null
);
create index on bubble_private.merges (first_bubble);
create index on bubble_private.merges (second_bubble);
create table bubble_private.merge_people (
  merge_id uuid not null references bubble_private.merges on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  first_side boolean not null,
  going boolean not null,
  -- When they opened what was left the next day.
  seen_at timestamptz,
  primary key (merge_id, user_id)
);
create index on bubble_private.merge_people (user_id);
create table bubble_private.merge_clicks (
  merge_id uuid not null references bubble_private.merges on delete cascade,
  from_user uuid not null references bubble_private.profiles(user_id) on delete cascade,
  to_user uuid not null references bubble_private.profiles(user_id) on delete cascade,
  primary key (merge_id, from_user, to_user),
  check (from_user <> to_user)
);
create index on bubble_private.merge_clicks (from_user);
create index on bubble_private.merge_clicks (to_user);

alter table bubble_private.bets enable row level security;
alter table bubble_private.bet_sides enable row level security;
alter table bubble_private.downs enable row level security;
alter table bubble_private.merge_asks enable row level security;
alter table bubble_private.merges enable row level security;
alter table bubble_private.merge_people enable row level security;
alter table bubble_private.merge_clicks enable row level security;
revoke all on bubble_private.bets, bubble_private.bet_sides, bubble_private.downs, bubble_private.merge_asks, bubble_private.merges,
  bubble_private.merge_people, bubble_private.merge_clicks from public, anon, authenticated;

insert into bubble_private.title_kinds (key, position, needs) values ('oracle', 7, 2);

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat',
    'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore',
    'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped'));

-- Bets -----------------------------------------------------------------------------------------------------------------

-- How a bet ended and when, or no row while it hasn't. What one side says stands after a day if nobody objects.
create function bubble_private.bet_outcome(b bubble_private.bets, out result text, out at timestamptz) returns setof record
language sql stable set search_path = '' as $$
  select b.result, b.settled_at where b.result is not null
  union all
  select b.said, b.said_at + interval '24 hours'
    where b.result is null and b.said is not null and not b.disputed and b.said_at + interval '24 hours' <= now();
$$;

create function bubble_private.bet_side_json(p_message uuid, p_side text, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(bubble_private.person_json(s.user_id) order by s.picked_at, s.user_id), '[]'::jsonb)
  from bubble_private.bet_sides s
  where s.message_id = p_message and s.side = p_side and not bubble_private.is_blocked(p_viewer, s.user_id);
$$;

create function bubble_private.bet_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('stake', b.stake, 'closesAt', b.closes_at,
    'mine', (select s.side from bubble_private.bet_sides s where s.message_id = b.message_id and s.user_id = p_viewer),
    'yes', bubble_private.bet_side_json(b.message_id, 'yes', p_viewer),
    'no', bubble_private.bet_side_json(b.message_id, 'no', p_viewer),
    'said', case when o.result is null and b.said is not null then jsonb_build_object('result', b.said, 'by', bubble_private.person_json(b.said_by),
      'side', (select s.side from bubble_private.bet_sides s where s.message_id = b.message_id and s.user_id = b.said_by)) end,
    'disputed', b.disputed, 'result', o.result, 'settledAt', o.at)
  from bubble_private.bets b left join lateral bubble_private.bet_outcome(b) o on true
  where b.message_id = p_message;
$$;

-- Locks a bet the person can see and that hasn't ended.
create function bubble_private.open_bet(p_message uuid) returns bubble_private.bets
language plpgsql set search_path = '' as $$
declare msg bubble_private.chat_messages; b bubble_private.bets;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  msg := bubble_private.require_chat_message(p_message);
  select * into b from bubble_private.bets x where x.message_id = msg.id for update;
  if b.message_id is null then raise exception 'Message not found.'; end if;
  if exists (select from bubble_private.bet_outcome(b)) then raise exception 'This bet is settled.'; end if;
  return b;
end $$;

-- Calls something in a bubble's chat. The caller is on yes. p_hours is how long everyone has to pick a side.
create function public.call_bet(p_bubble uuid, p_claim text, p_stake text, p_hours integer, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; output jsonb; msg uuid;
  words text := regexp_replace(btrim(coalesce(p_claim, '')), '\s+', ' ', 'g');
  loser text := regexp_replace(btrim(coalesce(p_stake, '')), '\s+', ' ', 'g');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(words) not between 1 and 140 then raise exception 'Use 1–140 characters for what you’re calling.'; end if;
  if length(loser) > 80 then raise exception 'Use up to 80 characters for what the loser does.'; end if;
  if p_hours is null or p_hours not in (1, 24, 168) then raise exception 'Choose how long people have to pick a side.'; end if;
  select * into claim from bubble_private.claim_request('call_bet', p_request,
    jsonb_build_object('bubble', p_bubble, 'claim', words, 'stake', loser, 'hours', p_hours));
  if claim.replay then return claim.stored; end if;
  msg := (public.send_chat(p_bubble, words, p_request) ->> 'id')::uuid;
  insert into bubble_private.bets (message_id, bubble_id, stake, closes_at) values (msg, p_bubble, loser, now() + make_interval(hours => p_hours));
  insert into bubble_private.bet_sides (message_id, user_id, side) values (msg, uid, 'yes');
  output := bubble_private.chat_message_json(msg, uid);
  update bubble_private.request_keys set result = output where actor = uid and operation = 'call_bet' and request_id = p_request;
  return output;
end $$;

-- Picks a side, changes it, or steps back out with null.
create function public.pick_side(p_message uuid, p_side text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); b bubble_private.bets;
begin
  if p_side is not null and p_side not in ('yes', 'no') then raise exception 'Choose yes or no.'; end if;
  b := bubble_private.open_bet(p_message);
  if b.closes_at <= now() then raise exception 'This bet is closed. Sides can’t change now.'; end if;
  if exists (select from bubble_private.chat_messages c where c.id = p_message and c.sender_id = uid) then
    raise exception 'You called it, so you’re on yes.'; end if;
  if p_side is null then
    delete from bubble_private.bet_sides where message_id = p_message and user_id = uid;
  else
    insert into bubble_private.bet_sides (message_id, user_id, side) values (p_message, uid, p_side)
      on conflict (message_id, user_id) do update set side = excluded.side, picked_at = clock_timestamp()
      where bubble_private.bet_sides.side <> excluded.side;
  end if;
  perform bubble_private.signal_bubble(b.bubble_id, 'chat');
  return bubble_private.chat_message_json(p_message, uid);
end $$;

-- Says how it ended: yes, no, or off. Anyone with a side can.
create function public.settle_bet(p_message uuid, p_result text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); b bubble_private.bets; mine text; theirs text; against boolean; target uuid; done boolean;
begin
  if p_result is null or p_result not in ('yes', 'no', 'off') then raise exception 'Choose how it ended.'; end if;
  b := bubble_private.open_bet(p_message);
  select s.side into mine from bubble_private.bet_sides s where s.message_id = p_message and s.user_id = uid;
  if mine is null then raise exception 'Choose a side first.'; end if;
  against := exists (select from bubble_private.bet_sides s where s.message_id = p_message and s.side <> mine
    and bubble_private.is_active_member(b.bubble_id, s.user_id));
  select s.side into theirs from bubble_private.bet_sides s where s.message_id = p_message and s.user_id = b.said_by;
  done := not against or (p_result <> 'off' and p_result <> mine) or (p_result = b.said and theirs is distinct from mine);
  if done then
    update bubble_private.bets set result = p_result, settled_at = now(), closes_at = least(closes_at, now()) where message_id = p_message;
  elsif b.said is not null and theirs is distinct from mine then
    -- The other side says something else happened.
    update bubble_private.bets set said = null, said_by = null, said_at = null, disputed = true where message_id = p_message;
  elsif b.said is distinct from p_result then
    update bubble_private.bets set said = p_result, said_by = uid, said_at = now(), closes_at = least(closes_at, now()) where message_id = p_message;
  else
    return bubble_private.chat_message_json(p_message, uid);
  end if;
  for target in select s.user_id from bubble_private.bet_sides s join bubble_private.bets x on x.message_id = s.message_id
      where s.message_id = p_message and s.user_id <> uid and (done or (x.said is not null and s.side <> mine))
        and bubble_private.is_active_member(b.bubble_id, s.user_id) and not bubble_private.is_blocked(uid, s.user_id) loop
    perform bubble_private.notify(target, case when done then 'bet_settled' else 'bet_said' end,
      case when done then 'bet_settled:' else 'bet_said:' end || p_message, null, not done, b.bubble_id, uid, null, null, null, null, null, p_message::text);
  end loop;
  perform bubble_private.signal_bubble(b.bubble_id, 'chat');
  return bubble_private.chat_message_json(p_message, uid);
end $$;

-- Bets still going, newest first, then the last twenty that ended.
create function public.list_bets(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return (with seen as (select c.id, c.seq, o.at from bubble_private.bets b join bubble_private.chat_messages c on c.id = b.message_id
      left join lateral bubble_private.bet_outcome(b) o on true
      where b.bubble_id = p_bubble and bubble_private.can_read_chat(c, uid))
    select jsonb_build_object(
      'open', coalesce((select jsonb_agg(bubble_private.chat_message_json(x.id, uid) order by x.seq desc)
        from (select * from seen where at is null order by seq desc limit 50) x), '[]'::jsonb),
      'settled', coalesce((select jsonb_agg(bubble_private.chat_message_json(x.id, uid) order by x.at desc, x.seq desc)
        from (select * from seen where at is not null order by at desc, seq desc limit 20) x), '[]'::jsonb)));
end $$;

-- Down tonight -----------------------------------------------------------------------------------------------------------

-- What one person sees: whether they are down and, only if so, who else is.
create function bubble_private.down_json(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  with mine as (select d.night from bubble_private.downs d where d.bubble_id = p_bubble and d.user_id = p_viewer
    and d.night = bubble_private.question_day(p_bubble))
  select jsonb_build_object('on', exists (select from mine),
    'until', (bubble_private.question_day(p_bubble) + 1 + time '05:00') at time zone coalesce(
      (select b.question_zone from bubble_private.bubbles b where b.id = p_bubble), 'UTC'),
    'people', coalesce((select jsonb_agg(bubble_private.person_json(d.user_id) order by d.at, d.user_id)
      from bubble_private.downs d join mine on mine.night = d.night
      where d.bubble_id = p_bubble and d.user_id <> p_viewer and bubble_private.is_active_member(p_bubble, d.user_id)
        and not bubble_private.is_blocked(p_viewer, d.user_id)), '[]'::jsonb));
$$;

create function public.get_down(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  return bubble_private.down_json(p_bubble, auth.uid());
end $$;

-- Says it or takes it back. Only people who are down themselves are told.
create function public.set_down(p_bubble uuid, p_on boolean, p_zone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tonight date; person jsonb; target uuid; fresh boolean := false;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if p_on is null then raise exception 'Choose on or off.'; end if;
  if p_zone is not null and exists (select from bubble_private.bubbles b where b.id = p_bubble and b.question_zone is null)
      and exists (select from pg_timezone_names z where z.name = p_zone) then
    update bubble_private.bubbles set question_zone = p_zone where id = p_bubble and question_zone is null;
  end if;
  -- Two people saying it at once must still find each other.
  perform pg_advisory_xact_lock(hashtextextended('down:' || p_bubble, 0));
  tonight := bubble_private.question_day(p_bubble);
  delete from bubble_private.downs where bubble_id = p_bubble and night < tonight;
  if p_on then
    insert into bubble_private.downs (bubble_id, user_id, night) values (p_bubble, uid, tonight) on conflict do nothing;
    fresh := found;
  end if;
  for person in select x from jsonb_array_elements(bubble_private.down_json(p_bubble, uid) -> 'people') x loop
    target := (person ->> 'userId')::uuid;
    if fresh then
      perform bubble_private.notify(target, 'down', 'down:' || p_bubble || ':' || tonight, null, false, p_bubble, uid,
        null, null, null, null, null);
    end if;
    perform bubble_private.signal_user(target, 'down', p_bubble);
  end loop;
  if not p_on then delete from bubble_private.downs where bubble_id = p_bubble and user_id = uid; end if;
  perform bubble_private.signal_user(uid, 'down', p_bubble);
  return bubble_private.down_json(p_bubble, uid);
end $$;

-- Merge ----------------------------------------------------------------------------------------------------------------

create function bubble_private.is_merge(p_bubble uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.merges where bubble_id = p_bubble);
$$;

-- A merge doesn't take one of the three bubbles a person can host.
create or replace function bubble_private.hosted_count(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
  where m.user_id = p_user and m.status = 'active' and m.role = 'admin' and b.status = 'active' and not bubble_private.is_merge(b.id);
$$;

-- Whether a bubble is in a merge that hasn't popped.
create function bubble_private.merging(p_bubble uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.merges g join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
    where p_bubble in (g.first_bubble, g.second_bubble) and g.pops_at > now());
$$;

-- Still waiting for an answer, for as long as the night isn't over.
create function bubble_private.ask_waiting(a bubble_private.merge_asks) returns boolean
language sql stable set search_path = '' as $$
  select a.status = 'pending' and (a.night + 1 + time '05:00') at time zone a.zone > now()
    and bubble_private.is_admin(a.from_bubble, a.asked_by) and not bubble_private.is_blocked(a.asked_by, a.asked_user)
    and exists (select from bubble_private.bubbles b where b.id = a.from_bubble and b.status = 'active');
$$;

-- Enough to draw a bubble. Its cover photo is only for its own members.
create function bubble_private.bubble_card(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'look', case when bubble_private.is_active_member(b.id, p_viewer) or l.look ->> 'cover' is distinct from 'photo'
      then l.look else l.look || '{"cover": null, "photo": null}'::jsonb end)
  from bubble_private.bubbles b cross join lateral (select bubble_private.look_json(b.id) as look) l where b.id = p_bubble;
$$;

create function bubble_private.merge_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if bubble_private.is_merge(new.bubble_id) then raise exception 'Only the two bubbles in a merge can come to it.'; end if;
  return new;
end $$;
create trigger invitations_not_in_merges before insert on bubble_private.invitations
  for each row execute function bubble_private.merge_only();
create trigger referrals_not_in_merges before insert on bubble_private.referrals
  for each row execute function bubble_private.merge_only();

-- Pops every merge whose time is up and tells the people who were in it.
create function bubble_private.pop_merges() returns integer
language plpgsql security definer set search_path = '' as $$
declare bid uuid; target uuid; made integer := 0;
begin
  for bid in select b.id from bubble_private.bubbles b join bubble_private.merges g on g.bubble_id = b.id
      where b.status = 'active' and g.pops_at <= now() for update of b skip locked loop
    update bubble_private.bubbles set status = 'popped', closed_at = now() where id = bid;
    for target in select m.user_id from bubble_private.members m where m.bubble_id = bid and m.status = 'active' loop
      perform bubble_private.notify(target, 'merge_popped', 'merge_popped:' || bid, null, false, bid, null, null, null, null, null, null);
      perform bubble_private.signal_user(target, 'merge');
    end loop;
    made := made + 1;
  end loop;
  return made;
end $$;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-merges-pop', '*/5 * * * *', 'select bubble_private.pop_merges()');
  end if;
end $$;

-- A host asks a friend to bring one of their bubbles, on a night within the next month.
create function public.ask_merge(p_bubble uuid, p_user uuid, p_night date, p_words text, p_zone text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; aid uuid; output jsonb; today date;
  line text := regexp_replace(btrim(coalesce(p_words, '')), '\s+', ' ', 'g');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.lock_bubble(p_bubble);
  if not bubble_private.is_active_member(p_bubble, uid) then raise exception 'Bubble not found.'; end if;
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can start a merge.'; end if;
  if bubble_private.is_merge(p_bubble) then raise exception 'Choose one of your own bubbles.'; end if;
  if p_user is null or not bubble_private.can_message(uid, p_user) then raise exception 'Person not found.'; end if;
  if length(line) > 140 then raise exception 'Use up to 140 characters to say why.'; end if;
  if p_zone is null or not exists (select from pg_timezone_names z where z.name = p_zone) then raise exception 'Choose a time zone.'; end if;
  select * into claim from bubble_private.claim_request('ask_merge', p_request,
    jsonb_build_object('bubble', p_bubble, 'user', p_user, 'night', p_night, 'words', line));
  if claim.replay then return claim.stored; end if;
  today := ((now() at time zone p_zone) - interval '5 hours')::date;
  if p_night is null or p_night < today or p_night > today + 30 then raise exception 'Choose a night in the next 30 days.'; end if;
  if bubble_private.merging(p_bubble) then raise exception 'One merge at a time. This bubble already has one coming up.'; end if;
  update bubble_private.merge_asks a set status = 'withdrawn', decided_at = now()
    where a.from_bubble = p_bubble and a.status = 'pending' and (a.asked_user = p_user or not bubble_private.ask_waiting(a));
  if (select count(*) from bubble_private.merge_asks a where a.from_bubble = p_bubble and a.status = 'pending') >= 3 then
    raise exception 'You have too many pending merges. Wait for an answer first.'; end if;
  insert into bubble_private.merge_asks (from_bubble, asked_by, asked_user, night, zone, words)
    values (p_bubble, uid, p_user, p_night, p_zone, line) returning id into aid;
  output := jsonb_build_object('id', aid);
  update bubble_private.request_keys set result = output where actor = uid and operation = 'ask_merge' and request_id = p_request;
  perform bubble_private.notify(p_user, 'merge_ask', 'merge_ask:' || aid, null, false, null, uid, null, null, null, null, null,
    (select b.name from bubble_private.bubbles b where b.id = p_bubble));
  perform bubble_private.signal_user(p_user, 'merge');
  return output;
end $$;

create function public.withdraw_merge(p_ask uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a bubble_private.merge_asks;
begin
  perform bubble_private.verified_email();
  update bubble_private.merge_asks x set status = 'withdrawn', decided_at = now()
    where x.id = p_ask and x.status in ('pending', 'declined') and bubble_private.is_admin(x.from_bubble, auth.uid()) returning * into a;
  if a.id is null then raise exception 'That merge is no longer available.'; end if;
  perform bubble_private.signal_user(a.asked_user, 'merge');
end $$;

-- Says yes by choosing which of your bubbles to bring, or no with null. A yes makes the merged bubble, run by both hosts.
create function public.answer_merge(p_ask uuid, p_bubble uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); a bubble_private.merge_asks; one bubble_private.bubbles; two bubble_private.bubbles; mid uuid; m record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  select * into a from bubble_private.merge_asks x where x.id = p_ask and x.asked_user = uid;
  if a.id is null then raise exception 'That merge is no longer available.'; end if;
  if p_bubble is not null then
    -- Bubbles are locked before anything else, always in the same order.
    if not bubble_private.is_admin(p_bubble, uid) or bubble_private.is_merge(p_bubble) or p_bubble = a.from_bubble then
      raise exception 'Choose one of your own bubbles.'; end if;
    perform bubble_private.lock_bubble(least(p_bubble, a.from_bubble));
    perform bubble_private.lock_bubble(greatest(p_bubble, a.from_bubble));
  end if;
  select * into a from bubble_private.merge_asks x where x.id = p_ask for update;
  if not bubble_private.ask_waiting(a) then raise exception 'That merge is no longer available.'; end if;
  if p_bubble is null then
    update bubble_private.merge_asks set status = 'declined', decided_at = now() where id = a.id;
    perform bubble_private.signal_user(a.asked_by, 'merge');
    return null;
  end if;
  if bubble_private.merging(a.from_bubble) or bubble_private.merging(p_bubble) then
    raise exception 'One merge at a time. One of these bubbles already has one coming up.'; end if;
  select * into one from bubble_private.bubbles where id = a.from_bubble;
  select * into two from bubble_private.bubbles where id = p_bubble;
  insert into bubble_private.bubbles (name, created_by, theme, name_style, grain, cover, question_zone)
    values (btrim(left(btrim(one.name), 28)) || ' × ' || btrim(left(btrim(two.name), 28)), a.asked_by, coalesce(one.theme, two.theme), one.name_style, one.grain,
      case when one.cover is distinct from 'photo' then one.cover when two.cover is distinct from 'photo' then two.cover end, a.zone)
    returning id into mid;
  insert into bubble_private.merges (bubble_id, first_bubble, second_bubble, first_name, second_name, night, pops_at)
    values (mid, one.id, two.id, one.name, two.name, a.night, (a.night + 1 + time '12:00') at time zone a.zone);
  insert into bubble_private.merge_people (merge_id, user_id, first_side, going) values (mid, a.asked_by, true, true), (mid, uid, false, true);
  insert into bubble_private.members (bubble_id, user_id, role) values (mid, a.asked_by, 'admin'), (mid, uid, 'admin');
  update bubble_private.merge_asks set status = 'accepted', decided_at = now() where id = a.id;
  update bubble_private.merge_asks set status = 'withdrawn', decided_at = now() where status = 'pending' and from_bubble in (one.id, two.id);
  perform bubble_private.notify(a.asked_by, 'merge_yes', 'merge_yes:' || mid, null, false, mid, uid, null, null, null, null, null);
  -- Someone in both bubbles hears once.
  for m in select distinct on (x.user_id) x.user_id, x.bubble_id from bubble_private.members x
      where x.bubble_id in (one.id, two.id) and x.status = 'active' and x.user_id not in (uid, a.asked_by)
      order by x.user_id, x.bubble_id <> one.id loop
    perform bubble_private.notify(m.user_id, 'merge_on', 'merge_on:' || mid, null, false, m.bubble_id, null, null, null, null, null, null,
      case when m.bubble_id = one.id then two.name else one.name end);
    perform bubble_private.signal_user(m.user_id, 'merge');
  end loop;
  perform bubble_private.signal_user(a.asked_by, 'merge');
  return jsonb_build_object('bubbleId', mid);
end $$;

-- Whether you are coming to a merge one of your bubbles is in.
create function public.join_merge(p_merge uuid, p_going boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); g bubble_private.merges;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_going is null then raise exception 'Choose yes or no.'; end if;
  select * into g from bubble_private.merges x where x.bubble_id = p_merge and x.pops_at > now()
    and (bubble_private.is_active_member(x.first_bubble, uid) or bubble_private.is_active_member(x.second_bubble, uid))
    and not exists (select from bubble_private.members m where m.bubble_id = p_merge and m.user_id = uid and m.status = 'removed');
  if g.bubble_id is null then raise exception 'That merge is no longer available.'; end if;
  perform bubble_private.lock_bubble(p_merge);
  if bubble_private.is_active_member(p_merge, uid) then
    if p_going then return; end if;
    raise exception 'Use leave to remove yourself.';
  end if;
  insert into bubble_private.merge_people (merge_id, user_id, first_side, going)
    values (p_merge, uid, bubble_private.is_active_member(g.first_bubble, uid), p_going)
    on conflict (merge_id, user_id) do update set going = excluded.going;
  if p_going then
    insert into bubble_private.members (bubble_id, user_id) values (p_merge, uid)
      on conflict (bubble_id, user_id) do update set status = 'active', role = 'member', joined_at = now(), left_at = null;
  end if;
  update bubble_private.notifications set read_at = now() where user_id = uid and dedupe_key = 'merge_on:' || p_merge and read_at is null;
  perform bubble_private.signal_user(uid, 'merge');
end $$;

-- Everything about merges that is waiting for you, for Home and for the bubble that asked.
create function public.list_merges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.pop_merges();
  return jsonb_build_object(
    'asks', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'by', bubble_private.person_json(a.asked_by),
        'bubble', bubble_private.bubble_card(a.from_bubble, uid), 'night', a.night, 'words', a.words) order by a.created_at desc, a.id)
      from bubble_private.merge_asks a where a.asked_user = uid and bubble_private.ask_waiting(a)), '[]'::jsonb),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', g.bubble_id, 'night', g.night,
        'mine', bubble_private.bubble_card(case when s.first then g.first_bubble else g.second_bubble end, uid),
        'theirs', bubble_private.bubble_card(case when s.first then g.second_bubble else g.first_bubble end, uid),
        'going', (select count(*) from bubble_private.members m where m.bubble_id = g.bubble_id and m.status = 'active')) order by g.night, g.bubble_id)
      from bubble_private.merges g join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
      cross join lateral (select bubble_private.is_active_member(g.first_bubble, uid) as first, bubble_private.is_active_member(g.second_bubble, uid) as second) s
      where (s.first or s.second) and g.first_bubble is not null and g.second_bubble is not null
        and not exists (select from bubble_private.merge_people p where p.merge_id = g.bubble_id and p.user_id = uid)), '[]'::jsonb),
    'popped', coalesce((select jsonb_agg(jsonb_build_object('id', g.bubble_id, 'night', g.night, 'bubble', bubble_private.bubble_card(g.bubble_id, uid))
        order by g.pops_at desc, g.bubble_id)
      from bubble_private.merges g join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'popped'
      join bubble_private.merge_people p on p.merge_id = g.bubble_id and p.user_id = uid and p.seen_at is null
      where bubble_private.is_active_member(g.bubble_id, uid) and g.pops_at > now() - interval '7 days'), '[]'::jsonb),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'bubbleId', a.from_bubble, 'to', bubble_private.person_json(a.asked_user),
        'night', a.night, 'declined', a.status = 'declined') order by a.created_at desc, a.id)
      from bubble_private.merge_asks a where bubble_private.is_admin(a.from_bubble, uid)
        and (bubble_private.ask_waiting(a) or a.status = 'declined' and (a.night + 1 + time '05:00') at time zone a.zone > now())), '[]'::jsonb));
end $$;

-- What a merge left behind: who was there, the photos, and who you'd like to stay in touch with. Only for people in it.
create function public.get_merge(p_merge uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); g bubble_private.merges; popped boolean;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.pop_merges();
  select x.* into g from bubble_private.merges x join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'popped'
    where x.bubble_id = p_merge and bubble_private.is_active_member(p_merge, uid);
  if g.bubble_id is null then raise exception 'That merge is not available.'; end if;
  update bubble_private.merge_people set seen_at = now() where merge_id = p_merge and user_id = uid and seen_at is null;
  update bubble_private.notifications set read_at = now() where user_id = uid and kind = 'merge_popped' and bubble_id = p_merge and read_at is null;
  if found then perform bubble_private.signal_user(uid, 'notifications'); end if;
  return jsonb_build_object('id', g.bubble_id, 'night', g.night, 'bubble', bubble_private.bubble_card(p_merge, uid),
    'from', jsonb_build_array(g.first_name, g.second_name),
    'choosing', g.pops_at + interval '7 days' > now(),
    'people', coalesce((select jsonb_agg(bubble_private.person_json(m.user_id) || jsonb_build_object(
        'from', case when p.first_side then g.first_name else g.second_name end,
        'connected', bubble_private.connected(uid, m.user_id),
        'picked', exists (select from bubble_private.merge_clicks c where c.merge_id = p_merge and c.from_user = uid and c.to_user = m.user_id))
        order by pr.display_name, m.user_id)
      from bubble_private.members m join bubble_private.merge_people p on p.merge_id = m.bubble_id and p.user_id = m.user_id
      join bubble_private.profiles pr on pr.user_id = m.user_id
      where m.bubble_id = p_merge and m.status = 'active' and m.user_id <> uid and not bubble_private.is_blocked(uid, m.user_id)), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(bubble_private.media_json(x) order by x.created_at, x.id) from (select o.* from bubble_private.media_objects o
        join bubble_private.attachments t on t.media_id = o.id and t.cover_bubble_id is null
        where o.bubble_id = p_merge and o.state = 'ready' and not bubble_private.is_blocked(uid, o.owner_id)
        order by o.created_at desc, o.id limit 100) x), '[]'::jsonb));
end $$;

-- Quietly picks someone from a merge that has popped. If they pick you too you stay connected, and only then does either hear.
create function public.pick_from_merge(p_merge uuid, p_user uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); matched boolean := false;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_on is null then raise exception 'Choose yes or no.'; end if;
  if not exists (select from bubble_private.merges g join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'popped'
      where g.bubble_id = p_merge and g.pops_at + interval '7 days' > now()) or not bubble_private.is_active_member(p_merge, uid) then
    raise exception 'That merge is not available.'; end if;
  if p_user is null or p_user = uid or not bubble_private.is_active_member(p_merge, p_user) or bubble_private.is_blocked(uid, p_user) then
    raise exception 'Person not found.'; end if;
  -- Two people picking each other at once must still match.
  perform pg_advisory_xact_lock(hashtextextended('click:' || p_merge || least(uid, p_user) || greatest(uid, p_user), 0));
  if not p_on then
    delete from bubble_private.merge_clicks where merge_id = p_merge and from_user = uid and to_user = p_user;
  else
    insert into bubble_private.merge_clicks (merge_id, from_user, to_user) values (p_merge, uid, p_user) on conflict do nothing;
    matched := exists (select from bubble_private.merge_clicks where merge_id = p_merge and from_user = p_user and to_user = uid);
    if matched then
      insert into bubble_private.connections (user_a, user_b) values (least(uid, p_user), greatest(uid, p_user)) on conflict do nothing;
      if found then
        perform bubble_private.notify(p_user, 'connected', 'clicked:' || p_merge || ':' || uid, null, false, null, uid, null, null, null, null, null);
        perform bubble_private.signal_user(uid, 'dm');
        perform bubble_private.signal_user(p_user, 'dm');
      end if;
    end if;
  end if;
  return jsonb_build_object('connected', matched);
end $$;

-- The merges one bubble has been in that you went to, newest first, for its Lore.
create function public.list_past_merges(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.bubble_id, 'night', g.night, 'poppedAt', g.pops_at,
      'with', case when g.first_bubble = p_bubble then g.second_name else g.first_name end,
      'people', (select count(*) from bubble_private.members m where m.bubble_id = g.bubble_id and m.status = 'active')) order by g.pops_at desc, g.bubble_id)
    from bubble_private.merges g join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'popped'
    where p_bubble in (g.first_bubble, g.second_bubble) and bubble_private.is_active_member(g.bubble_id, uid)), '[]'::jsonb);
end $$;

-- A popped merge's photos stay open to the people who were in it.
create or replace function bubble_media.can_read(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from bubble_private.media_objects m
    join bubble_private.attachments a on a.media_id = m.id
    left join bubble_private.bubbles b on b.id = m.bubble_id
    where m.object_key = p_key and m.state = 'ready' and (
      (m.bubble_id is not null and b.status in ('active', 'popped') and bubble_private.is_active_member(m.bubble_id, auth.uid()))
      or (a.message_id is not null and exists (select from bubble_private.messages x
          join bubble_private.dm_threads t on t.id = x.thread_id
          where x.id = a.message_id and auth.uid() in (t.user_a, t.user_b)))));
$$;

-- Same as before, with bets, Down and merges added ------------------------------------------------------------------------

create or replace function bubble_private.chat_message_json(p_message uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'bubbleId', c.bubble_id, 'seq', c.seq, 'senderId', c.sender_id,
    'senderName', pr.display_name, 'body', c.body, 'createdAt', c.created_at,
    'lore', exists (select from bubble_private.lore l where l.chat_message_id = c.id),
    'bet', bubble_private.bet_json(c.id, p_viewer),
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

create or replace function bubble_private.title_scores(p_bubble uuid, p_from timestamptz, p_to timestamptz)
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
      where x.closed >= p_from and x.closed < p_to and x.closed <= now()
    union all
    -- Being right only counts when somebody took the other side.
    select 'oracle', s.user_id, o.at from bubble_private.bets b cross join lateral bubble_private.bet_outcome(b) o
      join bubble_private.bet_sides s on s.message_id = b.message_id and s.side = o.result
      where b.bubble_id = p_bubble and o.at >= p_from and o.at < p_to
        and exists (select from bubble_private.bet_sides y where y.message_id = b.message_id and y.side <> s.side))
  select c.key, c.user_id, count(*)::integer, max(c.at)
  from counted c
  where bubble_private.is_active_member(p_bubble, c.user_id)
    and not exists (select from bubble_private.title_passes p where p.bubble_id = p_bubble and p.key = c.key and p.user_id = c.user_id)
    and not exists (select from bubble_private.title_settings s where s.bubble_id = p_bubble and s.key = c.key and not s.active)
  group by c.key, c.user_id;
$$;

create or replace function bubble_private.settle(p_bubble uuid, p_zone text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare due integer; done integer; w integer; target uuid;
begin
  if bubble_private.is_merge(p_bubble) then return; end if;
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

create or replace function public.list_sundays(p_zone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); m record; w integer; result jsonb := '[]'::jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  for m in select x.bubble_id, x.joined_at from bubble_private.members x join bubble_private.bubbles b on b.id = x.bubble_id and b.status = 'active'
      where x.user_id = uid and x.status = 'active' and not bubble_private.is_merge(x.bubble_id) order by x.bubble_id loop
    perform bubble_private.settle(m.bubble_id, p_zone);
    w := bubble_private.weeks_done(m.bubble_id);
    continue when w < 1 or bubble_private.sunday_at(m.bubble_id, w) < greatest(m.joined_at, now() - interval '48 hours')
      or exists (select from bubble_private.sunday_reads r where r.bubble_id = m.bubble_id and r.user_id = uid and r.week >= w)
      or not bubble_private.sunday_worth_telling(m.bubble_id, w);
    result := result || bubble_private.sunday_json(m.bubble_id, w, uid);
  end loop;
  return result;
end $$;

create or replace function public.list_questions(p_zone text default null, p_bubble uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid; qid uuid; result jsonb := '[]'::jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_bubble is not null then perform bubble_private.require_member(p_bubble); end if;
  for bid in select m.bubble_id from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
      where m.user_id = uid and m.status = 'active' and (p_bubble is null or m.bubble_id = p_bubble)
        and not bubble_private.is_merge(m.bubble_id) order by m.bubble_id loop
    qid := bubble_private.ensure_question(bid, p_zone);
    if qid is not null and bubble_private.can_see_question(qid, uid) then
      result := result || bubble_private.question_json(qid, uid);
    end if;
  end loop;
  return result;
end $$;

create or replace function bubble_private.bubble_json(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'description', b.description, 'look', bubble_private.look_json(b.id),
    'merge', (select jsonb_build_object('night', g.night, 'popsAt', g.pops_at, 'from', jsonb_build_array(g.first_name, g.second_name),
        'other', bubble_private.bubble_card(g.second_bubble, p_viewer) -> 'look')
      from bubble_private.merges g where g.bubble_id = b.id),
    'role', (select m.role from bubble_private.members m where m.bubble_id = b.id and m.user_id = p_viewer),
    'members', coalesce((select jsonb_agg(jsonb_build_object('userId', m.user_id, 'displayName', p.display_name,
        'role', m.role) order by p.display_name, m.user_id)
      from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
      where m.bubble_id = b.id and m.status = 'active'), '[]'::jsonb),
    'invitations', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'email', i.email, 'name', ip.display_name,
          'kind', case when i.invited_user is not null then 'person' when i.email is null then 'link' else 'email' end,
          'expiresAt', i.expires_at) order by i.created_at, i.id)
      from bubble_private.invitations i left join bubble_private.profiles ip on ip.user_id = i.invited_user
      where i.bubble_id = b.id and i.status = 'pending' and i.expires_at > now()), '[]'::jsonb) else '[]'::jsonb end,
    'inviteReplies', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', i.id, 'name', rp.display_name, 'reason', i.decline_reason, 'at', i.resolved_at)
        order by i.resolved_at desc, i.id)
      from bubble_private.invitations i left join bubble_private.profiles rp on rp.user_id = i.responder_id
      where i.bubble_id = b.id and i.status = 'declined' and i.resolved_at > now() - interval '30 days'),
      '[]'::jsonb) else '[]'::jsonb end,
    'referrals', case when bubble_private.is_admin(b.id, p_viewer) then coalesce((select jsonb_agg(
        jsonb_build_object('id', r.id, 'email', r.email, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

create or replace function bubble_private.member_joined_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return null; end if;
  -- Everyone chose to come to a merge, one after another. Nobody needs an alert for each.
  if bubble_private.is_merge(new.bubble_id) then return null; end if;
  for target in select m.user_id from bubble_private.members m
      where m.bubble_id = new.bubble_id and m.status = 'active' and m.user_id <> new.user_id
        and not bubble_private.is_blocked(m.user_id, new.user_id) loop
    perform bubble_private.notify(target, 'member_joined',
      'joined:' || new.bubble_id || ':' || new.user_id || ':' || extract(epoch from new.joined_at)::bigint,
      null, false, new.bubble_id, new.user_id, null, null, null, null, null);
  end loop;
  return null;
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
    when 'sunday' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'lore' then exists (select from bubble_private.lore l where l.id::text = n.detail and bubble_private.can_see_lore(l, n.user_id))
    when 'bet_said' then exists (select from bubble_private.chat_messages c join bubble_private.bets t on t.message_id = c.id
      where c.id::text = n.detail and t.said is not null and t.result is null and bubble_private.can_read_chat(c, n.user_id))
      and exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
    when 'bet_settled' then exists (select from bubble_private.chat_messages c where c.id::text = n.detail and bubble_private.can_read_chat(c, n.user_id))
      and exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
    -- Only while it is still tonight and they are still down themselves.
    when 'down' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and jsonb_array_length(bubble_private.down_json(n.bubble_id, n.user_id) -> 'people') > 0
    when 'merge_ask' then exists (select from bubble_private.merge_asks a
      where 'merge_ask:' || a.id = n.dedupe_key and bubble_private.ask_waiting(a))
    when 'merge_yes' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'merge_on' then bubble_private.is_active_member(n.bubble_id, n.user_id) and exists (select from bubble_private.merges g
      join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
      where 'merge_on:' || g.bubble_id = n.dedupe_key and g.pops_at > now())
    when 'merge_popped' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'popped')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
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
        when 'bet_said' then 'Someone says a bet is settled. Agree?'
        when 'bet_settled' then 'A bet has been settled.'
        when 'down' then 'You’re not the only one down tonight.'
        when 'merge_ask' then 'A friend wants to merge bubbles for a night.'
        when 'merge_yes' then 'They said yes. Your merge is on.'
        when 'merge_on' then 'Your bubble is merging with another for a night. You in?'
        when 'merge_popped' then 'Your merge popped. Keep the photos and the people.'
        when 'event_created' then 'A new get-together was planned.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind in ('chat', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_yes', 'merge_popped') then n.bubble_id end,
        'eventId', case when n.kind in ('cohost', 'host_said', 'door_open', 'arrived', 'thanks') then n.event_id end)));
  end loop;
  return result;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;
revoke all on function public.call_bet(uuid, text, text, integer, uuid),
  public.pick_side(uuid, text),
  public.settle_bet(uuid, text),
  public.list_bets(uuid),
  public.get_down(uuid),
  public.set_down(uuid, boolean, text),
  public.ask_merge(uuid, uuid, date, text, text, uuid),
  public.withdraw_merge(uuid),
  public.answer_merge(uuid, uuid),
  public.join_merge(uuid, boolean),
  public.list_merges(),
  public.get_merge(uuid),
  public.pick_from_merge(uuid, uuid, boolean),
  public.list_past_merges(uuid)
  from public, anon, authenticated;
grant execute on function public.call_bet(uuid, text, text, integer, uuid),
  public.pick_side(uuid, text),
  public.settle_bet(uuid, text),
  public.list_bets(uuid),
  public.get_down(uuid),
  public.set_down(uuid, boolean, text),
  public.ask_merge(uuid, uuid, date, text, text, uuid),
  public.withdraw_merge(uuid),
  public.answer_merge(uuid, uuid),
  public.join_merge(uuid, boolean),
  public.list_merges(),
  public.get_merge(uuid),
  public.pick_from_merge(uuid, uuid, boolean),
  public.list_past_merges(uuid)
  to authenticated;
commit;
