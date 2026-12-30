-- Games for a bubble (#94–#96, #98, #102): a daily check-in and a question of the day. Hosts and co-hosts make them;
-- everyone in the bubble plays. A bubble runs two at a time. Scores are worked out from what people did, never stored.
--
-- There is no time zone on a profile, so the app tells the database which day it is for the person ("p_today"). It must
-- be within a day of the server's date, which stops anyone filling in last week. Someone who changes their phone's date by
-- a day could see an answer a day early; it is a game among friends, so that is accepted.
begin;

create table bubble_private.games (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  kind text not null check (kind in ('checkin', 'question')),
  title text not null check (char_length(title) between 1 and 60),
  theme text check (char_length(theme) between 1 and 40),
  activity text check (char_length(activity) between 1 and 80),
  unit text check (char_length(unit) between 1 and 20),
  starts_on date not null,
  weeks smallint not null check (weeks in (1, 2, 4)),
  ends_on date not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  ended_early boolean not null default false,
  ended_at timestamptz,
  created_by uuid not null references bubble_private.profiles,
  created_at timestamptz not null default now(),
  check ((kind = 'question' and theme is not null) or (kind = 'checkin' and activity is not null))
);
create index games_bubble_idx on bubble_private.games (bubble_id, status, ends_on);
alter table bubble_private.games enable row level security;

create table bubble_private.game_checkins (
  game_id uuid not null references bubble_private.games on delete cascade,
  user_id uuid not null references bubble_private.profiles on delete cascade,
  day date not null,
  done boolean not null,
  amount numeric(8, 2) check (amount is null or amount between 0 and 100000),
  primary key (game_id, user_id, day)
);
alter table bubble_private.game_checkins enable row level security;

-- A question belongs to a game. It has no day until it is its turn: the host's own questions go first, then the bank.
create table bubble_private.game_questions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references bubble_private.games on delete cascade,
  day date,
  source text not null check (source in ('host', 'bank', 'ai')),
  question text not null check (char_length(question) between 1 and 200),
  options text[] not null check (cardinality(options) between 2 and 4),
  answer smallint not null check (answer >= 0),
  created_at timestamptz not null default now(),
  skipped boolean not null default false,
  check (answer < cardinality(options))
);
create unique index game_questions_day_once on bubble_private.game_questions (game_id, day) where day is not null;
create index game_questions_queue_idx on bubble_private.game_questions (game_id, created_at) where day is null and not skipped;
alter table bubble_private.game_questions enable row level security;

create table bubble_private.game_answers (
  question_id uuid not null references bubble_private.game_questions on delete cascade,
  user_id uuid not null references bubble_private.profiles on delete cascade,
  choice smallint not null check (choice >= 0),
  answered_at timestamptz not null default now(),
  primary key (question_id, user_id)
);
alter table bubble_private.game_answers enable row level security;

create table bubble_private.game_question_bank (
  id serial primary key,
  theme text not null,
  question text not null,
  options text[] not null,
  answer smallint not null
);
alter table bubble_private.game_question_bank enable row level security;

insert into bubble_private.game_question_bank (theme, question, options, answer) values
  ('Movies', 'Who directed Jaws?', '{"George Lucas","Steven Spielberg","Ridley Scott","James Cameron"}', 1),
  ('Movies', 'In which film does a boy say “I see dead people”?', '{"The Sixth Sense","Poltergeist","The Others","Insidious"}', 0),
  ('Movies', 'Which animated film is about a rat who loves to cook?', '{"Flushed Away","Zootopia","Ratatouille","Bolt"}', 2),
  ('Movies', 'Who played Jack in Titanic?', '{"Brad Pitt","Leonardo DiCaprio","Matt Damon","Johnny Depp"}', 1),
  ('Movies', 'What is the toy cowboy called in Toy Story?', '{"Buzz","Woody","Rex","Slinky"}', 1),
  ('Geography', 'What is the capital of Australia?', '{"Sydney","Melbourne","Canberra","Perth"}', 2),
  ('Geography', 'Which is the longest river in Africa?', '{"Congo","Nile","Niger","Zambezi"}', 1),
  ('Geography', 'Which is the smallest country in the world by area?', '{"Monaco","Vatican City","San Marino","Malta"}', 1),
  ('Geography', 'Mount Kilimanjaro is in which country?', '{"Kenya","Uganda","Tanzania","Ethiopia"}', 2),
  ('Geography', 'Which is the largest ocean?', '{"Atlantic","Indian","Arctic","Pacific"}', 3),
  ('Food', 'Which country is sushi from?', '{"China","Japan","Korea","Thailand"}', 1),
  ('Food', 'What is the main ingredient of guacamole?', '{"Avocado","Peas","Lime","Tomato"}', 0),
  ('Food', 'Which spice is the most expensive by weight?', '{"Vanilla","Saffron","Cardamom","Cinnamon"}', 1),
  ('Food', 'What is paneer made from?', '{"Soybeans","Milk","Chickpeas","Coconut"}', 1),
  ('Food', 'Which nut is marzipan made from?', '{"Almond","Cashew","Walnut","Peanut"}', 0),
  ('Science', 'What is the chemical symbol for gold?', '{"Ag","Gd","Au","Go"}', 2),
  ('Science', 'Which planet is closest to the Sun?', '{"Venus","Mercury","Mars","Earth"}', 1),
  ('Science', 'How many bones does an adult human have?', '{"186","206","226","256"}', 1),
  ('Science', 'Which gas do plants take in from the air?', '{"Oxygen","Nitrogen","Carbon dioxide","Hydrogen"}', 2),
  ('Science', 'What is the hardest natural substance?', '{"Diamond","Quartz","Steel","Granite"}', 0),
  ('Music', 'Which band made the album Abbey Road?', '{"The Rolling Stones","The Beatles","Queen","Pink Floyd"}', 1),
  ('Music', 'How many strings does a standard guitar have?', '{"Four","Five","Six","Seven"}', 2),
  ('Music', 'Who is known as the King of Pop?', '{"Elvis Presley","Prince","Michael Jackson","Justin Timberlake"}', 2),
  ('Music', 'Which instrument has 88 keys?', '{"Organ","Piano","Accordion","Harp"}', 1),
  ('Music', 'Who sang Rolling in the Deep?', '{"Adele","Beyoncé","Rihanna","Taylor Swift"}', 0),
  ('Sports', 'How many players does a soccer team have on the field?', '{"9","10","11","12"}', 2),
  ('Sports', 'Which country hosted the 2016 Summer Olympics?', '{"China","Brazil","United Kingdom","Greece"}', 1),
  ('Sports', 'In tennis, what is a score of zero called?', '{"Nil","Love","Zip","Duck"}', 1),
  ('Sports', 'How many rings are on the Olympic flag?', '{"Four","Five","Six","Seven"}', 1),
  ('Sports', 'Which sport uses a shuttlecock?', '{"Badminton","Squash","Tennis","Pickleball"}', 0);

alter table bubble_private.bubble_cards add column game_id uuid references bubble_private.games on delete set null;

-- Helpers ---------------------------------------------------------------------------------------------------------

create function bubble_private.game_day(p_today date) returns date
language plpgsql stable set search_path = '' as $$
begin
  if p_today is null or abs(p_today - current_date) > 1 then raise exception 'Choose today’s date.'; end if;
  return p_today;
end $$;

create function bubble_private.game_bubble(p_game uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare bid uuid;
begin
  select g.bubble_id into bid from bubble_private.games g
    where g.id = p_game and exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.bubble_id = g.bubble_id and m.user_id = auth.uid() and m.status = 'active' and b.status = 'active');
  if bid is null then raise exception 'Game not found.'; end if;
  return bid;
end $$;

create function bubble_private.game_state(g bubble_private.games, p_today date) returns text
language sql immutable set search_path = '' as $$
  select case when g.status = 'ended' or p_today > g.ends_on then 'complete' when p_today < g.starts_on then 'upcoming' else 'running' end
$$;

-- Everyone in the bubble now, best first. People who left are not on it. Equal points share a rank.
create function bubble_private.game_board(p_game uuid) returns table (user_id uuid, name text, points integer, rank integer)
language sql stable security definer set search_path = '' as $$
  with g as (select * from bubble_private.games where id = p_game),
  m as (select mm.user_id, pr.display_name from bubble_private.members mm
      join g on g.bubble_id = mm.bubble_id join bubble_private.profiles pr on pr.user_id = mm.user_id where mm.status = 'active'),
  done as (select c.user_id, c.day, c.day - (row_number() over (partition by c.user_id order by c.day))::integer as grp
      from bubble_private.game_checkins c where c.game_id = p_game and c.done),
  runs as (select d.user_id, row_number() over (partition by d.user_id, d.grp order by d.day) as pos from done d),
  ci as (select r.user_id, count(*) + count(*) filter (where r.pos >= 3) as pts from runs r group by r.user_id),
  qa as (select a.user_id, count(*) as pts from bubble_private.game_answers a
      join bubble_private.game_questions q on q.id = a.question_id where q.game_id = p_game and a.choice = q.answer group by a.user_id),
  tot as (select m.user_id, m.display_name, (coalesce(ci.pts, 0) + coalesce(qa.pts, 0))::integer as pts
      from m left join ci on ci.user_id = m.user_id left join qa on qa.user_id = m.user_id)
  select t.user_id, t.display_name, t.pts, (rank() over (order by t.pts desc))::integer from tot t order by t.pts desc, t.display_name, t.user_id
$$;

-- Days in a row, counting back from today (or from yesterday, if today isn't done yet).
create function bubble_private.game_streak(p_game uuid, p_user uuid, p_today date) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare d date := p_today; n integer := 0;
begin
  if not exists (select from bubble_private.game_checkins where game_id = p_game and user_id = p_user and day = d and done) then d := d - 1; end if;
  while exists (select from bubble_private.game_checkins where game_id = p_game and user_id = p_user and day = d and done) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return n;
end $$;

create function bubble_private.game_json(p_game uuid, p_viewer uuid, p_today date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g bubble_private.games; st text; mine record; played boolean; winners jsonb; players integer;
begin
  select * into g from bubble_private.games where id = p_game;
  st := bubble_private.game_state(g, p_today);
  select * into mine from bubble_private.game_board(p_game) b where b.user_id = p_viewer;
  select count(*)::integer into players from bubble_private.game_board(p_game);
  played := st = 'running' and case g.kind
    when 'checkin' then exists (select from bubble_private.game_checkins c where c.game_id = g.id and c.user_id = p_viewer and c.day = p_today)
    else exists (select from bubble_private.game_answers a join bubble_private.game_questions q on q.id = a.question_id
      where q.game_id = g.id and q.day = p_today and a.user_id = p_viewer) end;
  select coalesce(jsonb_agg(b.name order by b.name), '[]'::jsonb) into winners from bubble_private.game_board(p_game) b where b.rank = 1 and b.points > 0;
  return jsonb_build_object('id', g.id, 'bubbleId', g.bubble_id, 'kind', g.kind, 'title', g.title, 'theme', g.theme, 'activity', g.activity,
    'unit', g.unit, 'startsOn', g.starts_on, 'endsOn', g.ends_on, 'weeks', g.weeks, 'state', st, 'endedEarly', g.ended_early,
    'players', players, 'myPoints', coalesce(mine.points, 0), 'myRank', mine.rank, 'playedToday', played,
    'winners', case when st = 'complete' then winners else '[]'::jsonb end,
    'queued', (select count(*)::integer from bubble_private.game_questions q where q.game_id = g.id and q.day is null and not q.skipped));
end $$;

-- The winner card goes up when a game ends, early or not. Nobody on the board with points means no card.
create function bubble_private.settle_game(p_game uuid, p_early boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare g bubble_private.games; names text[]; said text; mid uuid;
begin
  select * into g from bubble_private.games where id = p_game for update;
  if g.id is null or g.status <> 'active' then return; end if;
  update bubble_private.games set status = 'ended', ended_early = p_early, ended_at = now() where id = p_game;
  select array_agg(b.name order by b.name) into names from bubble_private.game_board(p_game) b where b.rank = 1 and b.points > 0;
  if names is null then return; end if;
  said := case when cardinality(names) = 1 then names[1]
    else array_to_string(names[1:cardinality(names) - 1], ', ') || ' and ' || names[cardinality(names)] end;
  mid := bubble_private.fizz_card(g.bubble_id, 'winner',
    '🏆 ' || said || case when cardinality(names) = 1 then ' won ' else ' tied for first in ' end || g.title || '!', null, null);
  update bubble_private.bubble_cards set game_id = g.id where message_id = mid;
end $$;

-- A game ends on its last day in every time zone, so it is settled the day after.
create function bubble_private.settle_due_games(p_bubble uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from bubble_private.games
      where status = 'active' and ends_on < current_date - 1 and (p_bubble is null or bubble_id = p_bubble) loop
    perform bubble_private.settle_game(r.id, false);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Today's question: the host's next one, else the bank's (this theme first), else any bank question not used in this game.
create function bubble_private.question_for(p_game uuid, p_day date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare g bubble_private.games; qid uuid; bank record;
begin
  select * into g from bubble_private.games where id = p_game for update;
  select id into qid from bubble_private.game_questions where game_id = p_game and day = p_day;
  if qid is not null then return qid; end if;
  select id into qid from bubble_private.game_questions where game_id = p_game and day is null and not skipped order by created_at, id limit 1 for update skip locked;
  if qid is not null then
    update bubble_private.game_questions set day = p_day where id = qid;
    return qid;
  end if;
  select b.* into bank from bubble_private.game_question_bank b
    where not exists (select from bubble_private.game_questions q where q.game_id = p_game and q.question = b.question)
    order by (lower(b.theme) = lower(g.theme)) desc, md5(b.id::text || p_game::text) limit 1;
  if bank.id is null then return null; end if;
  insert into bubble_private.game_questions (game_id, day, source, question, options, answer)
    values (p_game, p_day, 'bank', bank.question, bank.options, bank.answer) returning id into qid;
  return qid;
end $$;

-- Reading and playing -----------------------------------------------------------------------------------------------

create function public.list_games(p_bubble uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  today := bubble_private.game_day(p_today);
  perform bubble_private.settle_due_games(p_bubble);
  return coalesce((select jsonb_agg(bubble_private.game_json(x.id, uid, today)
      order by (x.status = 'ended'), x.starts_on, x.created_at, x.id)
    from (select * from bubble_private.games where bubble_id = p_bubble
      order by (status = 'ended'), coalesce(ended_at, created_at) desc limit 22) x), '[]'::jsonb);
end $$;

-- One game as you play it: today's step, your streak, and past questions with their answers.
create function public.get_round(p_game uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; bid uuid; g bubble_private.games; st text; qid uuid; q bubble_private.game_questions;
  mine record; result jsonb;
begin
  perform bubble_private.verified_email();
  bid := bubble_private.game_bubble(p_game);
  today := bubble_private.game_day(p_today);
  select * into g from bubble_private.games where id = p_game;
  st := bubble_private.game_state(g, today);
  result := jsonb_build_object('game', bubble_private.game_json(p_game, uid, today), 'today', today);
  if g.kind = 'checkin' then
    select * into mine from bubble_private.game_checkins c where c.game_id = p_game and c.user_id = uid and c.day = today;
    return result || jsonb_build_object('checkin', case when mine.day is not null then jsonb_build_object('done', mine.done, 'amount', mine.amount) end,
      'streak', bubble_private.game_streak(p_game, uid, today));
  end if;
  if st = 'running' then qid := bubble_private.question_for(p_game, today); end if;
  if qid is not null then
    select * into q from bubble_private.game_questions where id = qid;
    result := result || jsonb_build_object('question', jsonb_build_object('id', q.id, 'text', q.question, 'options', to_jsonb(q.options),
      'myChoice', (select a.choice from bubble_private.game_answers a where a.question_id = q.id and a.user_id = uid)));
  end if;
  return result || jsonb_build_object(
    'past', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'day', p.day, 'text', p.question, 'options', to_jsonb(p.options), 'answer', p.answer,
        'myChoice', (select a.choice from bubble_private.game_answers a where a.question_id = p.id and a.user_id = uid),
        'right', (select count(*)::integer from bubble_private.game_answers a where a.question_id = p.id and a.choice = p.answer),
        'answered', (select count(*)::integer from bubble_private.game_answers a where a.question_id = p.id)) order by p.day desc)
      from (select * from bubble_private.game_questions where game_id = p_game and day < today order by day desc limit 30) p), '[]'::jsonb),
    'queue', case when bubble_private.is_admin(bid, uid) then coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'text', k.question,
        'options', to_jsonb(k.options), 'answer', k.answer) order by k.created_at, k.id)
      from bubble_private.game_questions k where k.game_id = p_game and k.day is null and not k.skipped), '[]'::jsonb) else '[]'::jsonb end);
end $$;

create function public.check_in(p_game uuid, p_done boolean, p_amount numeric, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; g bubble_private.games;
begin
  perform bubble_private.verified_email();
  perform bubble_private.game_bubble(p_game);
  today := bubble_private.game_day(p_today);
  select * into g from bubble_private.games where id = p_game;
  if g.kind <> 'checkin' then raise exception 'This game has no check-in.'; end if;
  if bubble_private.game_state(g, today) <> 'running' then raise exception 'This game is not running today.'; end if;
  if p_done is null then raise exception 'Choose yes or no.'; end if;
  if p_amount is not null and (p_amount < 0 or p_amount > 100000) then raise exception 'Enter a number from 0 to 100000.'; end if;
  insert into bubble_private.game_checkins (game_id, user_id, day, done, amount)
    values (p_game, uid, today, p_done, case when p_done and g.unit is not null then p_amount end)
    on conflict (game_id, user_id, day) do update set done = excluded.done, amount = excluded.amount;
  return public.get_round(p_game, today);
end $$;

create function public.answer_game_question(p_question uuid, p_choice integer, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; q bubble_private.game_questions; g bubble_private.games;
begin
  perform bubble_private.verified_email();
  select * into q from bubble_private.game_questions where id = p_question;
  if q.id is null then raise exception 'Question not found.'; end if;
  perform bubble_private.game_bubble(q.game_id);
  today := bubble_private.game_day(p_today);
  select * into g from bubble_private.games where id = q.game_id;
  if q.day is distinct from today or bubble_private.game_state(g, today) <> 'running' then raise exception 'That question is no longer available.'; end if;
  if p_choice is null or p_choice < 0 or p_choice >= cardinality(q.options) then raise exception 'Choose one of the answers.'; end if;
  insert into bubble_private.game_answers (question_id, user_id, choice) values (p_question, uid, p_choice) on conflict do nothing;
  if not found then raise exception 'You already answered this one.'; end if;
  return public.get_round(q.game_id, today);
end $$;

create function public.get_leaderboard(p_game uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date;
begin
  perform bubble_private.verified_email();
  perform bubble_private.game_bubble(p_game);
  today := bubble_private.game_day(p_today);
  return jsonb_build_object('game', bubble_private.game_json(p_game, uid, today),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('userId', b.user_id, 'name', b.name, 'points', b.points, 'rank', b.rank) order by b.rank, b.name)
      from bubble_private.game_board(p_game) b), '[]'::jsonb));
end $$;

-- Hosts and co-hosts ----------------------------------------------------------------------------------------------

create function public.create_game(p_bubble uuid, p_kind text, p_title text, p_theme text, p_activity text, p_unit text, p_starts_on date,
  p_weeks integer, p_today date, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; title text := btrim(coalesce(p_title, '')); theme text := nullif(btrim(coalesce(p_theme, '')), '');
  activity text := nullif(btrim(coalesce(p_activity, '')), ''); unit text := nullif(btrim(coalesce(p_unit, '')), '');
  claim record; gid uuid; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can make a game.'; end if;
  today := bubble_private.game_day(p_today);
  if p_kind not in ('checkin', 'question') then raise exception 'Choose a kind of game.'; end if;
  if char_length(title) not between 1 and 60 then raise exception 'Use 1–60 characters for the name.'; end if;
  if p_kind = 'question' and (theme is null or char_length(theme) > 40) then raise exception 'Use 1–40 characters for the theme.'; end if;
  if p_kind = 'checkin' and (activity is null or char_length(activity) > 80) then raise exception 'Use 1–80 characters for the activity.'; end if;
  if unit is not null and char_length(unit) > 20 then raise exception 'Use 1–20 characters for the unit.'; end if;
  if p_weeks not in (1, 2, 4) then raise exception 'Choose 1, 2 or 4 weeks.'; end if;
  if p_starts_on is null or p_starts_on < today or p_starts_on > today + 60 then raise exception 'Choose a start in the next 60 days.'; end if;
  select * into claim from bubble_private.claim_request('create_game', p_request, jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'title', title,
    'theme', theme, 'activity', activity, 'unit', unit, 'starts', p_starts_on, 'weeks', p_weeks));
  if claim.replay then return claim.stored; end if;
  perform pg_advisory_xact_lock(hashtext(p_bubble::text));
  perform bubble_private.settle_due_games(p_bubble);
  if (select count(*) from bubble_private.games where bubble_id = p_bubble and status = 'active') >= 2 then
    raise exception 'A bubble can run two games at a time. End one first.';
  end if;
  insert into bubble_private.games (bubble_id, kind, title, theme, activity, unit, starts_on, weeks, ends_on, created_by)
    values (p_bubble, p_kind, title, case when p_kind = 'question' then theme end, case when p_kind = 'checkin' then activity end,
      case when p_kind = 'checkin' then unit end, p_starts_on, p_weeks, p_starts_on + p_weeks * 7 - 1, uid) returning id into gid;
  output := bubble_private.game_json(gid, uid, today);
  update bubble_private.request_keys set result = output where actor = uid and operation = 'create_game' and request_id = p_request;
  return output;
end $$;

create function public.end_game(p_game uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid;
begin
  perform bubble_private.verified_email();
  bid := bubble_private.game_bubble(p_game);
  if not bubble_private.is_admin(bid, uid) then raise exception 'Only a bubble admin can end a game.'; end if;
  if (select status from bubble_private.games where id = p_game) <> 'active' then raise exception 'That game is already over.'; end if;
  perform bubble_private.settle_game(p_game, true);
  return bubble_private.game_json(p_game, uid, current_date);
end $$;

create function public.delete_game(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  perform bubble_private.verified_email();
  bid := bubble_private.game_bubble(p_game);
  if not bubble_private.is_admin(bid, auth.uid()) then raise exception 'Only a bubble admin can delete a game.'; end if;
  delete from bubble_private.games where id = p_game;
end $$;

-- A question of the host's own. It is asked before any from the bank, in the order they were added.
create function public.queue_question(p_game uuid, p_question text, p_options text[], p_answer integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid; g bubble_private.games; text_ text := btrim(coalesce(p_question, '')); opts text[]; o text;
begin
  perform bubble_private.verified_email();
  bid := bubble_private.game_bubble(p_game);
  if not bubble_private.is_admin(bid, uid) then raise exception 'Only a bubble admin can add a question.'; end if;
  select * into g from bubble_private.games where id = p_game;
  if g.kind <> 'question' or g.status <> 'active' then raise exception 'This game takes no more questions.'; end if;
  if char_length(text_) not between 1 and 200 then raise exception 'Use 1–200 characters for the question.'; end if;
  if p_options is null or cardinality(p_options) not between 2 and 4 then raise exception 'Use 2–4 answers.'; end if;
  foreach o in array p_options loop
    if char_length(btrim(coalesce(o, ''))) not between 1 and 80 then raise exception 'Use 1–80 characters for each answer.'; end if;
    opts := array_append(opts, btrim(o));
  end loop;
  if p_answer is null or p_answer < 0 or p_answer >= cardinality(opts) then raise exception 'Choose which answer is right.'; end if;
  if (select count(*) from bubble_private.game_questions where game_id = p_game and day is null and not skipped) >= 60 then raise exception 'Use up the questions you have first.'; end if;
  insert into bubble_private.game_questions (game_id, source, question, options, answer, created_at)
    values (p_game, 'host', text_, opts, p_answer, now());
  return public.get_round(p_game, current_date);
end $$;

-- Takes today's question out if nobody has answered it, so the next one in line (yours first) takes its place.
create function public.swap_question(p_game uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid; today date; q bubble_private.game_questions;
begin
  perform bubble_private.verified_email();
  bid := bubble_private.game_bubble(p_game);
  if not bubble_private.is_admin(bid, uid) then raise exception 'Only a bubble admin can swap a question.'; end if;
  today := bubble_private.game_day(p_today);
  select * into q from bubble_private.game_questions where game_id = p_game and day = today for update;
  if q.id is null then raise exception 'Question not found.'; end if;
  if exists (select from bubble_private.game_answers where question_id = q.id) then raise exception 'Someone has already answered it.'; end if;
  -- Kept, but out of play: a question is not asked twice in one game, so the next one in line is a different one.
  update bubble_private.game_questions set day = null, skipped = true where id = q.id;
  return public.get_round(p_game, today);
end $$;

-- The cards: a winner card opens its game.
create or replace function public.list_bubble_cards(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'subjectId', c.subject_id, 'gameId', c.game_id,
      'message', bubble_private.chat_message_json(c.message_id, uid)) order by c.created_at desc, c.message_id)
    from (select * from bubble_private.bubble_cards where bubble_id = p_bubble and created_at > now() - interval '7 days'
      order by created_at desc, message_id limit 10) c), '[]'::jsonb);
end $$;

revoke all on function public.list_games(uuid, date), public.get_round(uuid, date), public.check_in(uuid, boolean, numeric, date),
  public.answer_game_question(uuid, integer, date), public.get_leaderboard(uuid, date),
  public.create_game(uuid, text, text, text, text, text, date, integer, date, uuid), public.end_game(uuid), public.delete_game(uuid),
  public.queue_question(uuid, text, text[], integer), public.swap_question(uuid, date) from public, anon, authenticated;
revoke all on function bubble_private.game_day(date), bubble_private.game_bubble(uuid), bubble_private.game_state(bubble_private.games, date),
  bubble_private.game_board(uuid), bubble_private.game_streak(uuid, uuid, date), bubble_private.game_json(uuid, uuid, date),
  bubble_private.settle_game(uuid, boolean), bubble_private.settle_due_games(uuid), bubble_private.question_for(uuid, date) from public, anon, authenticated;
grant execute on function public.list_games(uuid, date), public.get_round(uuid, date), public.check_in(uuid, boolean, numeric, date),
  public.answer_game_question(uuid, integer, date), public.get_leaderboard(uuid, date),
  public.create_game(uuid, text, text, text, text, text, date, integer, date, uuid), public.end_game(uuid), public.delete_game(uuid),
  public.queue_question(uuid, text, text[], integer), public.swap_question(uuid, date), public.list_bubble_cards(uuid) to authenticated;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-settle-games', '*/15 * * * *', 'select bubble_private.settle_due_games()');
  end if;
end $$;

commit;
