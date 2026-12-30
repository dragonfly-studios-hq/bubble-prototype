begin;

-- One daily question instead of two. The question of the day game now asks the bubble's own kind of question (who would,
-- this or that, two things off a list, and the ones members write) and there is no separate daily question any more. The
-- trivia it used to ask is gone, with its bank, its answers and the calls that wrote and swapped it.

drop function public.queue_question(uuid, text, text[], integer), public.swap_question(uuid, date),
  public.answer_game_question(uuid, integer, date), public.game_ai_brief(uuid, uuid), public.queue_ai_questions(uuid, uuid, jsonb),
  public.list_questions(text, uuid), public.list_past_questions(uuid, date, integer), public.answer_question(uuid, text),
  public.create_game(uuid, text, text, text, text, text, date, integer, date, uuid),
  bubble_private.question_for(uuid, date), bubble_private.ensure_question(uuid, text), bubble_private.question_json(uuid, uuid);
drop table bubble_private.game_answers, bubble_private.game_questions, bubble_private.game_question_bank;

-- Questions have nothing to be about any more, so a game has no theme. Dropping it takes the old rule about kinds with it.
alter table bubble_private.games drop column theme;
alter table bubble_private.games add constraint games_kind_needs check (kind = 'question' or activity is not null);

-- A game outlives whoever started it. Without this, nobody who had started one could delete their account.
alter table bubble_private.games alter column created_by drop not null;
alter table bubble_private.games drop constraint games_created_by_fkey;
alter table bubble_private.games add constraint games_created_by_fkey foreign key (created_by) references bubble_private.profiles on delete set null;

-- A question that has been asked belongs to the game that asked it. The ones from before games stay without one: they
-- still count for titles, and stop the same question coming round again too soon.
alter table bubble_private.questions add column game_id uuid references bubble_private.games on delete cascade;
alter table bubble_private.questions drop constraint questions_bubble_id_day_key;
create unique index questions_game_day_once on bubble_private.questions (game_id, day) where game_id is not null;

-- Asking ------------------------------------------------------------------------------------------------------------

-- Today's question in a game, made if there isn't one. The oldest question a member wrote goes first; otherwise every
-- third day puts two close things from a list side by side, and the rest come from the bank. Nobody is asked alone, and a
-- question about a friend needs three people.
create function bubble_private.question_for(p_game uuid, p_day date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare bid uuid; qid uuid; people integer; pair record; bank bubble_private.question_bank;
begin
  select g.bubble_id into bid from bubble_private.games g where g.id = p_game for update;
  select q.id into qid from bubble_private.questions q where q.game_id = p_game and q.day = p_day;
  if qid is not null then return qid; end if;
  select count(*) into people from bubble_private.members m where m.bubble_id = bid and m.status = 'active';
  if people < 2 then return null; end if;

  update bubble_private.questions set day = p_day, game_id = p_game where id = (select q.id from bubble_private.questions q
      where q.bubble_id = bid and q.day is null and (q.kind <> 'who' or people >= 3)
        and bubble_private.is_active_member(bid, q.author_id)
      order by q.created_at, q.id limit 1 for update skip locked)
    returning id into qid;
  if qid is not null then return qid; end if;

  if (p_day - date '2026-01-01') % 3 = 0 then
    select a.id as a, b.id as b, a.title as a_title, b.title as b_title into pair
      from bubble_private.list_items a join bubble_private.list_items b
        on b.bubble_id = a.bubble_id and b.category = a.category and b.id > a.id
      where a.bubble_id = bid and not exists (select from bubble_private.questions q where q.bubble_id = bid
        and least(q.item_a, q.item_b) = a.id and greatest(q.item_a, q.item_b) = b.id)
      order by abs(ln(a.score) - ln(b.score)), md5(a.id::text || b.id::text || p_day) limit 1;
    if found then
      insert into bubble_private.questions (bubble_id, game_id, day, kind, prompt, option_a, option_b, item_a, item_b)
        values (bid, p_game, p_day, 'list', 'You can only keep one.', pair.a_title, pair.b_title, pair.a, pair.b)
        returning id into qid;
      return qid;
    end if;
  end if;

  -- One this bubble hasn't had; once they run out, the one it had longest ago.
  select k.* into bank from bubble_private.question_bank k
    left join lateral (select max(q.day) as last from bubble_private.questions q
      where q.bubble_id = bid and q.bank_id = k.id) used on true
    where k.kind = 'either' or people >= 3
    order by used.last nulls first, md5(bid::text || k.id) limit 1;
  insert into bubble_private.questions (bubble_id, game_id, day, kind, prompt, option_a, option_b, bank_id)
    values (bid, p_game, p_day, bank.kind, bank.prompt, bank.option_a, bank.option_b, bank.id) returning id into qid;
  return qid;
end $$;

-- A question as one member sees it on their own day. `answers` stays null until they have answered, or the day is over.
create function bubble_private.question_json(p_question uuid, p_viewer uuid, p_today date) returns jsonb
language sql stable set search_path = '' as $$
  with q as (select * from bubble_private.questions x where x.id = p_question),
    given as (select coalesce(a.chosen_user::text, a.choice) as key, a.user_id, p.display_name, a.answered_at
      from bubble_private.question_answers a join bubble_private.profiles p on p.user_id = a.user_id
      where a.question_id = p_question
        and bubble_private.is_active_member((select bubble_id from q), a.user_id)
        and not bubble_private.is_blocked(p_viewer, a.user_id)
        and (a.chosen_user is null or not bubble_private.is_blocked(p_viewer, a.chosen_user)))
  select jsonb_build_object('id', q.id, 'bubbleId', q.bubble_id, 'day', q.day,
    'open', coalesce(q.day = p_today, false), 'kind', q.kind, 'prompt', q.prompt,
    'author', case when q.author_id is not null then (select jsonb_build_object('userId', p.user_id, 'displayName', p.display_name)
      from bubble_private.profiles p where p.user_id = q.author_id) end,
    'options', case when q.kind = 'who' then coalesce((select jsonb_agg(jsonb_build_object('key', m.user_id, 'label', p.display_name)
          order by p.display_name, m.user_id)
        from bubble_private.members m join bubble_private.profiles p on p.user_id = m.user_id
        where m.bubble_id = q.bubble_id and m.status = 'active' and not bubble_private.is_blocked(p_viewer, m.user_id)), '[]'::jsonb)
      else jsonb_build_array(jsonb_build_object('key', 'a', 'label', q.option_a), jsonb_build_object('key', 'b', 'label', q.option_b)) end,
    'mine', (select coalesce(a.chosen_user::text, a.choice) from bubble_private.question_answers a
      where a.question_id = q.id and a.user_id = p_viewer),
    'answered', (select count(*)::integer from given),
    'answers', case when exists (select from bubble_private.question_answers a where a.question_id = q.id and a.user_id = p_viewer)
        or q.day < p_today
      then coalesce((select jsonb_agg(jsonb_build_object('key', g.key, 'userId', g.user_id, 'displayName', g.display_name)
        order by g.answered_at, g.user_id) from given g), '[]'::jsonb) end)
  from q;
$$;

-- Scores ------------------------------------------------------------------------------------------------------------

-- Every day somebody played: a yes at a check-in, or an answer to the question. Both kinds of game score the same way.
create function bubble_private.game_days(p_game uuid) returns table (user_id uuid, day date)
language sql stable security definer set search_path = '' as $$
  select c.user_id, c.day from bubble_private.game_checkins c where c.game_id = p_game and c.done
  union
  select a.user_id, q.day from bubble_private.question_answers a join bubble_private.questions q on q.id = a.question_id where q.game_id = p_game
$$;

create or replace function bubble_private.game_board(p_game uuid) returns table (user_id uuid, name text, points integer, rank integer)
language sql stable security definer set search_path = '' as $$
  with m as (select mm.user_id, pr.display_name from bubble_private.members mm join bubble_private.games g on g.bubble_id = mm.bubble_id
      join bubble_private.profiles pr on pr.user_id = mm.user_id where g.id = p_game and mm.status = 'active'),
  done as (select d.user_id, d.day, d.day - (row_number() over (partition by d.user_id order by d.day))::integer as grp from bubble_private.game_days(p_game) d),
  runs as (select d.user_id, row_number() over (partition by d.user_id, d.grp order by d.day) as pos from done d),
  pts as (select r.user_id, count(*) + count(*) filter (where r.pos >= 3) as n from runs r group by r.user_id),
  tot as (select m.user_id, m.display_name, coalesce(pts.n, 0)::integer as pts from m left join pts on pts.user_id = m.user_id)
  select t.user_id, t.display_name, t.pts, (rank() over (order by t.pts desc))::integer from tot t order by t.pts desc, t.display_name, t.user_id
$$;

create or replace function bubble_private.game_streak(p_game uuid, p_user uuid, p_today date) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare days date[] := array(select d.day from bubble_private.game_days(p_game) d where d.user_id = p_user); d date := p_today; n integer := 0;
begin
  if not d = any (days) then d := d - 1; end if;
  while d = any (days) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return n;
end $$;

create or replace function bubble_private.game_json(p_game uuid, p_viewer uuid, p_today date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g bubble_private.games; st text; mine record; played boolean; winners jsonb; players integer;
begin
  select * into g from bubble_private.games where id = p_game;
  st := bubble_private.game_state(g, p_today);
  select * into mine from bubble_private.game_board(p_game) b where b.user_id = p_viewer;
  select count(*)::integer into players from bubble_private.game_board(p_game);
  played := st = 'running' and case g.kind
    when 'checkin' then exists (select from bubble_private.game_checkins c where c.game_id = g.id and c.user_id = p_viewer and c.day = p_today)
    else exists (select from bubble_private.game_days(p_game) d where d.user_id = p_viewer and d.day = p_today) end;
  select coalesce(jsonb_agg(b.name order by b.name), '[]'::jsonb) into winners from bubble_private.game_board(p_game) b where b.rank = 1 and b.points > 0;
  return jsonb_build_object('id', g.id, 'bubbleId', g.bubble_id, 'kind', g.kind, 'title', g.title, 'activity', g.activity,
    'unit', g.unit, 'startsOn', g.starts_on, 'endsOn', g.ends_on, 'weeks', g.weeks, 'state', st, 'endedEarly', g.ended_early,
    'players', players, 'myPoints', coalesce(mine.points, 0), 'myRank', mine.rank, 'playedToday', played,
    'winners', case when st = 'complete' then winners else '[]'::jsonb end);
end $$;

-- Playing -----------------------------------------------------------------------------------------------------------

-- One game as you play it: today's step, your streak, and the questions from before today with what everyone said.
create or replace function public.get_round(p_game uuid, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; g bubble_private.games; qid uuid; mine record; result jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.game_bubble(p_game);
  today := bubble_private.game_day(p_today);
  select * into g from bubble_private.games where id = p_game;
  result := jsonb_build_object('today', today, 'streak', bubble_private.game_streak(p_game, uid, today),
    'game', bubble_private.game_json(p_game, uid, today));
  if g.kind = 'checkin' then
    select * into mine from bubble_private.game_checkins c where c.game_id = p_game and c.user_id = uid and c.day = today;
    return result || jsonb_build_object('checkin', case when mine.day is not null then jsonb_build_object('done', mine.done, 'amount', mine.amount) end);
  end if;
  if bubble_private.game_state(g, today) = 'running' then qid := bubble_private.question_for(p_game, today); end if;
  return result || jsonb_build_object(
    'question', case when bubble_private.can_see_question(qid, uid) then bubble_private.question_json(qid, uid, today) end,
    'past', coalesce((select jsonb_agg(bubble_private.question_json(x.id, uid, today) order by x.day desc)
      from (select q.id, q.day from bubble_private.questions q where q.game_id = p_game and q.day < today
          and bubble_private.can_see_question(q.id, uid)
          and exists (select from bubble_private.question_answers a where a.question_id = q.id)
        order by q.day desc limit 30) x), '[]'::jsonb));
end $$;

-- p_key is a person's id for a question about a friend, and 'a' or 'b' for the others. The first answer stands, as giving
-- it shows you everyone else's; answering again returns the round as it is.
create function public.answer_game_question(p_question uuid, p_key text, p_today date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; q bubble_private.questions; g bubble_private.games; person uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if not bubble_private.can_see_question(p_question, uid) then raise exception 'Question not found.'; end if;
  select * into q from bubble_private.questions where id = p_question;
  select * into g from bubble_private.games where id = q.game_id;
  today := bubble_private.game_day(p_today);
  if g.id is null or q.day <> today or bubble_private.game_state(g, today) <> 'running' then
    raise exception 'Choose today’s question. This one has closed.'; end if;
  if q.kind = 'who' then
    select m.user_id into person from bubble_private.members m
      where m.bubble_id = q.bubble_id and m.status = 'active' and m.user_id::text = p_key and not bubble_private.is_blocked(uid, m.user_id);
    if person is null then raise exception 'Choose someone in this bubble.'; end if;
  elsif p_key is null or p_key not in ('a', 'b') then raise exception 'Choose one of the two.'; end if;
  insert into bubble_private.question_answers (question_id, user_id, chosen_user, choice)
    values (q.id, uid, person, case when q.kind <> 'who' then p_key end) on conflict do nothing;
  -- Keeping one of two things off a list counts there too.
  if found and q.kind = 'list' and q.item_a is not null and q.item_b is not null then
    perform bubble_private.record_pick(uid, case p_key when 'a' then q.item_a else q.item_b end, case p_key when 'a' then q.item_b else q.item_a end);
  end if;
  return public.get_round(g.id, today);
end $$;

-- p_zone is this phone's time zone. It sets the bubble's own the first time, so evening reminders go out in the evening.
create function public.create_game(p_bubble uuid, p_kind text, p_title text, p_activity text, p_unit text, p_starts_on date,
  p_weeks integer, p_today date, p_request uuid, p_zone text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date; title text := btrim(coalesce(p_title, ''));
  activity text := nullif(btrim(coalesce(p_activity, '')), ''); unit text := nullif(btrim(coalesce(p_unit, '')), '');
  claim record; gid uuid; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if not bubble_private.is_admin(p_bubble, uid) then raise exception 'Only a bubble admin can make a game.'; end if;
  today := bubble_private.game_day(p_today);
  if p_kind is null or p_kind not in ('checkin', 'question') then raise exception 'Choose a kind of game.'; end if;
  if char_length(title) not between 1 and 60 then raise exception 'Use 1–60 characters for the name.'; end if;
  if p_kind = 'checkin' and (activity is null or char_length(activity) > 80) then raise exception 'Use 1–80 characters for the activity.'; end if;
  if unit is not null and char_length(unit) > 20 then raise exception 'Use 1–20 characters for the unit.'; end if;
  if p_weeks is null or p_weeks not in (1, 2, 4) then raise exception 'Choose 1, 2 or 4 weeks.'; end if;
  if p_starts_on is null or p_starts_on < today or p_starts_on > today + 60 then raise exception 'Choose a start in the next 60 days.'; end if;
  select * into claim from bubble_private.claim_request('create_game', p_request, jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'title', title,
    'activity', activity, 'unit', unit, 'starts', p_starts_on, 'weeks', p_weeks));
  if claim.replay then return claim.stored; end if;
  perform pg_advisory_xact_lock(hashtext(p_bubble::text));
  perform bubble_private.settle_due_games(p_bubble);
  if (select count(*) from bubble_private.games where bubble_id = p_bubble and status = 'active') >= 2 then
    raise exception 'A bubble can run two games at a time. End one first.';
  end if;
  if p_kind = 'question' and exists (select from bubble_private.games where bubble_id = p_bubble and status = 'active' and kind = 'question') then
    raise exception 'This bubble already has a question of the day. End that one first.';
  end if;
  update bubble_private.bubbles b set question_zone = p_zone where b.id = p_bubble and b.question_zone is null
    and exists (select from pg_timezone_names z where z.name = p_zone);
  insert into bubble_private.games (bubble_id, kind, title, activity, unit, starts_on, weeks, ends_on, created_by)
    values (p_bubble, p_kind, title, case when p_kind = 'checkin' then activity end, case when p_kind = 'checkin' then unit end,
      p_starts_on, p_weeks, p_starts_on + p_weeks * 7 - 1, uid) returning id into gid;
  output := bubble_private.game_json(gid, uid, today);
  update bubble_private.request_keys set result = output where actor = uid and operation = 'create_game' and request_id = p_request;
  return output;
end $$;

-- Nobody is reminded of a question that is never asked because they are the only one there.
create or replace function bubble_private.game_waiting(p_game uuid, p_user uuid, p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from bubble_private.games g
    join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
    join bubble_private.members m on m.bubble_id = g.bubble_id and m.user_id = p_user and m.status = 'active'
    cross join lateral (select (p_now at time zone coalesce(b.question_zone, 'UTC'))::date as today) d
    where g.id = p_game and g.status = 'active' and d.today between g.starts_on and g.ends_on
      and not exists (select from bubble_private.game_checkins c where c.game_id = g.id and c.user_id = p_user and c.day = d.today)
      and not exists (select from bubble_private.game_days(g.id) x where x.user_id = p_user and x.day = d.today)
      and (g.kind = 'checkin' or (select count(*) from bubble_private.members o where o.bubble_id = g.bubble_id and o.status = 'active') > 1))
$$;

revoke all on function bubble_private.question_for(uuid, date), bubble_private.question_json(uuid, uuid, date), bubble_private.game_days(uuid),
  public.answer_game_question(uuid, text, date), public.create_game(uuid, text, text, text, text, date, integer, date, uuid, text) from public, anon, authenticated;
grant execute on function public.answer_game_question(uuid, text, date), public.create_game(uuid, text, text, text, text, date, integer, date, uuid, text) to authenticated;

commit;
