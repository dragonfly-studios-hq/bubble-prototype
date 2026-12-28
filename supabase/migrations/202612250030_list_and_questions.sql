begin;

-- The List: one ranking per bubble, built by picking between two things at a time.
-- The daily question: one a day per bubble, with everyone's answers hidden until you give yours.
--
-- The List keeps five separate rankings (food, watching, music, places, everything else), because a film and a taco
-- can't be compared. Each person has one pick per pair and can change it. Things nobody has compared yet have no rank.
-- Recommendations posted in the bubble join the List by themselves.
--
-- A question asks about a friend, offers two choices, or puts two things from the List side by side; that last kind
-- counts as a pick. It is made the first time anyone looks that day, so nothing has to run on a schedule. Members can
-- write their own, and those go first. There is no streak and no alert.

-- Tables -------------------------------------------------------------------------------------------------------

create table bubble_private.list_items (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  category text not null check (category in ('food', 'watch', 'music', 'places', 'other')),
  title text not null check (length(btrim(title)) between 1 and 80),
  added_by uuid not null references bubble_private.profiles(user_id) on delete cascade,
  -- The recommendation it came from, if any.
  post_id uuid references bubble_private.posts on delete set null,
  -- Strength worked out from every pick; see rank_list.
  score double precision not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  unique (id, bubble_id, category)
);
create unique index on bubble_private.list_items (bubble_id, category, lower(btrim(title)));
create index on bubble_private.list_items (added_by);
create index on bubble_private.list_items (post_id) where post_id is not null;

-- One pick per person and pair, whichever way round the pair was shown. Both things are in the same ranking.
create table bubble_private.list_picks (
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  low_id uuid not null,
  high_id uuid not null,
  winner_id uuid not null check (winner_id in (low_id, high_id)),
  bubble_id uuid not null,
  category text not null,
  picked_at timestamptz not null default clock_timestamp(),
  primary key (user_id, low_id, high_id),
  check (low_id < high_id),
  foreign key (low_id, bubble_id, category) references bubble_private.list_items (id, bubble_id, category) on delete cascade,
  foreign key (high_id, bubble_id, category) references bubble_private.list_items (id, bubble_id, category) on delete cascade
);
create index on bubble_private.list_picks (low_id);
create index on bubble_private.list_picks (high_id);
create index on bubble_private.list_picks (bubble_id, category);

-- Questions that come with the app. Kind ones only: nobody should dread the answer.
create table bubble_private.question_bank (
  id smallint primary key,
  kind text not null check (kind in ('who', 'either')),
  prompt text not null,
  option_a text,
  option_b text,
  check ((kind = 'either') = (option_a is not null and option_b is not null))
);

-- day is null while a question written by a member waits for its turn.
create table bubble_private.questions (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  day date,
  kind text not null check (kind in ('who', 'either', 'list')),
  prompt text not null check (length(btrim(prompt)) between 1 and 120),
  option_a text check (length(btrim(option_a)) between 1 and 80),
  option_b text check (length(btrim(option_b)) between 1 and 80),
  item_a uuid references bubble_private.list_items on delete set null,
  item_b uuid references bubble_private.list_items on delete set null,
  author_id uuid references bubble_private.profiles(user_id) on delete cascade,
  bank_id smallint references bubble_private.question_bank,
  created_at timestamptz not null default clock_timestamp(),
  unique (bubble_id, day),
  check ((kind = 'who') = (option_a is null and option_b is null)),
  check (day is not null or author_id is not null)
);
create index on bubble_private.questions (author_id) where author_id is not null;
create index on bubble_private.questions (item_a) where item_a is not null;
create index on bubble_private.questions (item_b) where item_b is not null;

create table bubble_private.question_answers (
  question_id uuid not null references bubble_private.questions on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  chosen_user uuid references bubble_private.profiles(user_id) on delete cascade,
  choice text check (choice in ('a', 'b')),
  answered_at timestamptz not null default clock_timestamp(),
  primary key (question_id, user_id),
  check (num_nonnulls(chosen_user, choice) = 1)
);
create index on bubble_private.question_answers (user_id);
create index on bubble_private.question_answers (chosen_user) where chosen_user is not null;

-- Everyone in a bubble shares one day, set by the first phone that asked. It turns over at five in the morning, so a
-- late night still belongs to the day before.
alter table bubble_private.bubbles add column question_zone text;

alter table bubble_private.list_items enable row level security;
alter table bubble_private.list_picks enable row level security;
alter table bubble_private.question_bank enable row level security;
alter table bubble_private.questions enable row level security;
alter table bubble_private.question_answers enable row level security;
revoke all on bubble_private.list_items, bubble_private.list_picks, bubble_private.question_bank, bubble_private.questions,
  bubble_private.question_answers from public, anon, authenticated;

insert into bubble_private.question_bank (id, kind, prompt, option_a, option_b) values
  (1, 'who', 'Who would you call at 3am?', null, null),
  (2, 'who', 'Who is most likely to be running late right now?', null, null),
  (3, 'who', 'Who picks the best places to eat?', null, null),
  (4, 'who', 'Who would win a cooking show?', null, null),
  (5, 'who', 'Who should be in charge of the playlist?', null, null),
  (6, 'who', 'Who would talk their way past the bouncer?', null, null),
  (7, 'who', 'Who would survive longest on a desert island?', null, null),
  (8, 'who', 'Who is secretly the most competitive?', null, null),
  (9, 'who', 'Who tells the best stories?', null, null),
  (10, 'who', 'Who would you want on your quiz team?', null, null),
  (11, 'who', 'Who will say “one more” tonight?', null, null),
  (12, 'who', 'Who gives the best advice?', null, null),
  (13, 'who', 'Who would adopt a dog on a whim?', null, null),
  (14, 'who', 'Who is most likely to become famous by accident?', null, null),
  (15, 'who', 'Who should plan the next trip?', null, null),
  (16, 'who', 'Who would you trust to pack your bag?', null, null),
  (17, 'who', 'Who laughs at their own jokes the most?', null, null),
  (18, 'who', 'Who would win at karaoke?', null, null),
  (19, 'who', 'Who always finds the best thing on the menu?', null, null),
  (20, 'who', 'Who would make the best film villain?', null, null),
  (21, 'who', 'Who deserves a day off?', null, null),
  (22, 'who', 'Who would befriend the taxi driver?', null, null),
  (23, 'who', 'Who will still be dancing when the lights come on?', null, null),
  (24, 'who', 'Who has the best taste in films?', null, null),
  (25, 'who', 'Who would you want next to you on a long flight?', null, null),
  (26, 'who', 'Who would accidentally join a cult and end up running it?', null, null),
  (27, 'who', 'Who makes everyone feel welcome?', null, null),
  (28, 'who', 'Who would order for the whole table?', null, null),
  (29, 'who', 'Who has the best camera roll?', null, null),
  (30, 'who', 'Who should give the toast?', null, null),
  (31, 'either', 'Pick a seat.', 'Window', 'Aisle'),
  (32, 'either', 'Friday night.', 'Big night out', 'Everyone on one sofa'),
  (33, 'either', 'The last slice.', 'Take it', 'Offer it first'),
  (34, 'either', 'You can only keep one.', 'Breakfast', 'Dinner'),
  (35, 'either', 'On vacation.', 'Every hour planned', 'No plan at all'),
  (36, 'either', 'Pick a superpower.', 'Fly', 'Pause time'),
  (37, 'either', 'On the road.', 'Drive', 'Choose the music'),
  (38, 'either', 'At the party.', 'First to arrive', 'Last to leave'),
  (39, 'either', 'Pick one forever.', 'Beach', 'Mountains'),
  (40, 'either', 'Spoilers.', 'Tell me everything', 'Not a word'),
  (41, 'either', 'Someone sings happy birthday to you.', 'Love it', 'Hide'),
  (42, 'either', 'Ordering.', 'The usual', 'Something new'),
  (43, 'either', 'It’s raining on the picnic.', 'Move it indoors', 'Get wet'),
  (44, 'either', 'Your phone dies for a day.', 'Bliss', 'Panic'),
  (45, 'either', 'Late-night food.', 'Something salty', 'Something sweet'),
  (46, 'either', 'Sunday morning.', 'Up early', 'Do not disturb'),
  (47, 'either', 'The bill arrives.', 'Split it evenly', 'Work it out'),
  (48, 'either', 'Pick a time machine.', 'A hundred years back', 'A hundred years ahead'),
  (49, 'either', 'Meeting a friend’s new partner.', 'Charm them', 'Interview them'),
  (50, 'either', 'You find a stranger’s diary.', 'Read a page', 'Hand it in');

-- The List: helpers -----------------------------------------------------------------------------------------------

-- Turns every pick in one ranking into a strength for each thing (Bradley–Terry). Beating something strong counts for
-- more than beating something weak. Each thing also gets one imaginary win and loss against an average one, so a
-- single pick can't send it straight to the top.
create function bubble_private.rank_list(p_bubble uuid, p_category text) returns void
language plpgsql security definer set search_path = '' as $$
declare ids uuid[]; wins integer[]; s double precision[]; nxt double precision[]; pi integer[]; pj integer[];
  pn integer[];
begin
  perform pg_advisory_xact_lock(hashtextextended('list:' || p_bubble || ':' || p_category, 0));
  select array_agg(i.id order by i.id), array_agg((select count(*)::integer from bubble_private.list_picks k where k.winner_id = i.id) order by i.id),
      array_agg(1::double precision order by i.id)
    into ids, wins, s from bubble_private.list_items i where i.bubble_id = p_bubble and i.category = p_category;
  if ids is null then return; end if;
  select array_agg(x.a), array_agg(x.b), array_agg(x.n) into pi, pj, pn from (
    with spot as (select u.id, u.k::integer as k from unnest(ids) with ordinality u(id, k)),
      pair as (select l.k as lo, h.k as hi, count(*)::integer as n from bubble_private.list_picks p
        join spot l on l.id = p.low_id join spot h on h.id = p.high_id
        where p.bubble_id = p_bubble and p.category = p_category group by l.k, h.k)
    select lo as a, hi as b, n from pair union all select hi, lo, n from pair) x;
  if pi is not null then
    for step in 1..30 loop
      select array_agg((wins[g.k] + 1) / (coalesce(t.d, 0) + 2 / (s[g.k] + 1)) order by g.k) into nxt
        from generate_subscripts(ids, 1) g(k)
        left join (select e.a, sum(e.n / (s[e.a] + s[e.b])) as d from unnest(pi, pj, pn) e(a, b, n) group by e.a) t on t.a = g.k;
      s := nxt;
    end loop;
  end if;
  update bubble_private.list_items i set score = u.v from unnest(ids, s) u(id, v)
    where i.id = u.id and i.score is distinct from u.v;
end $$;

-- Runs once for each statement, however many picks it touched (an account or a thing being deleted takes many).
create function bubble_private.picks_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select distinct c.bubble_id, c.category from changed c order by 1, 2 loop
    perform bubble_private.rank_list(r.bubble_id, r.category);
    perform bubble_private.signal_bubble(r.bubble_id, 'list');
  end loop;
  return null;
end $$;
create trigger list_picks_added after insert on bubble_private.list_picks
  referencing new table as changed for each statement execute function bubble_private.picks_changed();
create trigger list_picks_moved after update on bubble_private.list_picks
  referencing new table as changed for each statement execute function bubble_private.picks_changed();
create trigger list_picks_removed after delete on bubble_private.list_picks
  referencing old table as changed for each statement execute function bubble_private.picks_changed();
create trigger list_items_signal after insert or delete on bubble_private.list_items
  for each row execute function bubble_private.signal_change('list');

create function bubble_private.record_pick(p_user uuid, p_winner uuid, p_loser uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into bubble_private.list_picks (user_id, low_id, high_id, winner_id, bubble_id, category)
    select p_user, least(w.id, l.id), greatest(w.id, l.id), w.id, w.bubble_id, w.category
    from bubble_private.list_items w join bubble_private.list_items l
      on l.id = p_loser and l.bubble_id = w.bubble_id and l.category = w.category and l.id <> w.id
    where w.id = p_winner
    on conflict (user_id, low_id, high_id) do update set winner_id = excluded.winner_id, picked_at = clock_timestamp();
end $$;

-- What one member sees, best first. Things added by someone they have blocked are left out, and ranks close the gap.
create function bubble_private.list_rows(p_bubble uuid, p_viewer uuid)
  returns table (id uuid, category text, title text, added_by uuid, post_id uuid, created_at timestamptz,
    score double precision, picks integer, wins integer, place integer)
language sql stable set search_path = '' as $$
  select x.id, x.category, x.title, x.added_by, x.post_id, x.created_at, x.score, x.picks, x.wins,
    case when x.picks > 0 then (row_number() over (partition by x.category, x.picks > 0
      order by x.score desc, x.wins desc, x.created_at, x.id))::integer end
  from (select i.*, t.picks, t.wins from bubble_private.list_items i
    cross join lateral (select count(*)::integer picks, (count(*) filter (where k.winner_id = i.id))::integer wins
      from bubble_private.list_picks k where i.id in (k.low_id, k.high_id)) t
    where i.bubble_id = p_bubble and not bubble_private.is_blocked(p_viewer, i.added_by)) x;
$$;

create function bubble_private.list_item_json(r record, p_viewer uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  return jsonb_build_object('id', r.id, 'category', r.category, 'title', r.title, 'rank', r.place, 'picks', r.picks,
    'wins', r.wins, 'postId', r.post_id, 'createdAt', r.created_at, 'addedBy', jsonb_build_object('userId', r.added_by,
      'displayName', (select p.display_name from bubble_private.profiles p where p.user_id = r.added_by)));
end $$;

create function bubble_private.list_category(p_activity text) returns text
language sql immutable set search_path = '' as $$
  select case when p_activity = 'ate' then 'food' when p_activity = 'watched' then 'watch'
    when p_activity in ('listened', 'live_music') then 'music' when p_activity in ('went', 'hiked') then 'places' else 'other' end;
$$;

-- The thing, if the caller can see it now.
create function bubble_private.require_list_item(p_item uuid) returns bubble_private.list_items
language plpgsql stable set search_path = '' as $$
declare item bubble_private.list_items;
begin
  select * into item from bubble_private.list_items i where i.id = p_item;
  if item.id is null or bubble_private.is_blocked(auth.uid(), item.added_by)
      or not bubble_private.is_active_member(item.bubble_id, auth.uid())
      or not exists (select from bubble_private.bubbles b where b.id = item.bubble_id and b.status = 'active') then
    raise exception 'That’s no longer available on the List.'; end if;
  return item;
end $$;

-- A recommendation joins the List by itself, unless it is there already, the name is too long or the List is full.
create function bubble_private.recommendation_listed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into bubble_private.list_items (bubble_id, category, title, added_by, post_id)
    select p.bubble_id, bubble_private.list_category(a.activity_type), btrim(a.title), p.author_id, p.id
    from bubble_private.activities a join bubble_private.posts p on p.id = a.post_id
    where a.post_id = new.post_id and length(btrim(a.title)) <= 80
      and (select count(*) from bubble_private.list_items i where i.bubble_id = p.bubble_id) < 300
    on conflict do nothing;
  return null;
end $$;
create trigger recommendations_listed after insert on bubble_private.recommendations
  for each row execute function bubble_private.recommendation_listed();

insert into bubble_private.list_items (bubble_id, category, title, added_by, post_id, created_at)
  select p.bubble_id, bubble_private.list_category(a.activity_type), btrim(a.title), p.author_id, p.id, p.created_at
  from bubble_private.recommendations r join bubble_private.activities a on a.post_id = r.post_id
  join bubble_private.posts p on p.id = r.post_id where length(btrim(a.title)) <= 80
  order by p.created_at on conflict do nothing;

-- The List: client RPCs --------------------------------------------------------------------------------------------

-- Everything on a bubble's List, best first in each ranking. Things nobody has compared have no rank and come last.
create function public.get_list(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(bubble_private.list_item_json(r, uid) order by r.category, r.place nulls last, r.created_at desc, r.id)
    from bubble_private.list_rows(p_bubble, uid) r), '[]'::jsonb);
end $$;

create function public.add_list_item(p_bubble uuid, p_category text, p_title text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; output jsonb; new_id uuid; name text := regexp_replace(btrim(coalesce(p_title, '')), '\s+', ' ', 'g');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if p_category is null or p_category not in ('food', 'watch', 'music', 'places', 'other') then
    raise exception 'Choose where it belongs.'; end if;
  if length(name) not between 1 and 80 then raise exception 'Use 1–80 characters for the name.'; end if;
  select * into claim from bubble_private.claim_request('add_list_item', p_request,
    jsonb_build_object('bubble', p_bubble, 'category', p_category, 'title', name));
  if claim.replay then return claim.stored; end if;
  perform bubble_private.lock_bubble(p_bubble);
  if (select count(*) from bubble_private.list_items i where i.bubble_id = p_bubble) >= 300 then
    raise exception 'Keep the List to 300 things. Take one off first.'; end if;
  insert into bubble_private.list_items (bubble_id, category, title, added_by) values (p_bubble, p_category, name, uid)
    on conflict do nothing returning id into new_id;
  if new_id is null then raise exception 'That’s already on the List.'; end if;
  select bubble_private.list_item_json(r, uid) into output from bubble_private.list_rows(p_bubble, uid) r where r.id = new_id;
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'add_list_item' and request_id = p_request;
  return output;
end $$;

-- Whoever added it, or a bubble admin. Its picks go with it.
create function public.remove_list_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare item bubble_private.list_items;
begin
  perform bubble_private.verified_email();
  item := bubble_private.require_list_item(p_item);
  if item.added_by <> auth.uid() and not bubble_private.is_admin(item.bubble_id, auth.uid()) then
    raise exception 'Only a bubble admin or whoever added it can take it off.'; end if;
  delete from bubble_private.list_items where id = p_item;
end $$;

-- The next two things for you to choose between: a pair you haven't picked from, as close in strength as possible, as
-- that says the most. With p_item, one of them is always that thing. p_skip lists things you said you don't know.
-- Null when there is nothing left to compare.
create function public.next_list_pair(p_bubble uuid, p_category text, p_item uuid default null, p_skip uuid[] default '{}')
  returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if p_item is not null then perform bubble_private.require_list_item(p_item); end if;
  with seen as (select * from bubble_private.list_rows(p_bubble, uid) r
      where r.category = p_category and not (r.id = any(coalesce(p_skip, '{}'))))
  select jsonb_build_object('a', bubble_private.list_item_json(a, uid), 'b', bubble_private.list_item_json(b, uid)) into output
    from seen a join seen b on b.id <> a.id
    where (case when p_item is null then a.id < b.id else a.id = p_item end)
      and not exists (select from bubble_private.list_picks k where k.user_id = uid
        and k.low_id = least(a.id, b.id) and k.high_id = greatest(a.id, b.id))
    order by case when p_item is null then least(a.picks, b.picks) else (b.picks = 0)::integer end, abs(ln(a.score) - ln(b.score)), b.picks, a.id, b.id
    limit 1;
  return output;
end $$;

-- Says which of two things is better. Picking again for the same two replaces your earlier pick.
create function public.pick_list_item(p_winner uuid, p_loser uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w bubble_private.list_items; l bubble_private.list_items;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  w := bubble_private.require_list_item(p_winner);
  l := bubble_private.require_list_item(p_loser);
  if w.id = l.id or w.bubble_id <> l.bubble_id or w.category <> l.category then
    raise exception 'Choose between two things from the same ranking.'; end if;
  perform bubble_private.record_pick(auth.uid(), w.id, l.id);
end $$;

-- The daily question: helpers ----------------------------------------------------------------------------------------

create function bubble_private.question_day(p_bubble uuid) returns date
language sql stable set search_path = '' as $$
  select ((now() at time zone coalesce(b.question_zone, 'UTC')) - interval '5 hours')::date
  from bubble_private.bubbles b where b.id = p_bubble;
$$;

-- Makes today's question if there isn't one. The oldest question a member wrote goes first; otherwise every third day
-- offers two things from the List, and the rest come from the app's own. Needs at least two people, or three for a
-- question about a friend.
create function bubble_private.ensure_question(p_bubble uuid, p_zone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare today date; qid uuid; people integer; first_item record; bank bubble_private.question_bank;
begin
  if p_zone is not null and exists (select from bubble_private.bubbles b where b.id = p_bubble and b.question_zone is null)
      and exists (select from pg_timezone_names z where z.name = p_zone) then
    update bubble_private.bubbles set question_zone = p_zone where id = p_bubble and question_zone is null;
  end if;
  today := bubble_private.question_day(p_bubble);
  select q.id into qid from bubble_private.questions q where q.bubble_id = p_bubble and q.day = today;
  if qid is not null then return qid; end if;
  select count(*) into people from bubble_private.members m where m.bubble_id = p_bubble and m.status = 'active';
  if people < 2 then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended('question:' || p_bubble, 0));
  select q.id into qid from bubble_private.questions q where q.bubble_id = p_bubble and q.day = today;
  if qid is not null then return qid; end if;

  update bubble_private.questions set day = today where id = (select q.id from bubble_private.questions q
      where q.bubble_id = p_bubble and q.day is null and (q.kind <> 'who' or people >= 3)
        and bubble_private.is_active_member(p_bubble, q.author_id)
      order by q.created_at, q.id limit 1)
    returning id into qid;
  if qid is not null then return qid; end if;

  if (today - date '2026-01-01') % 3 = 0 then
    select a.id as a, b.id as b, a.title as a_title, b.title as b_title into first_item
      from bubble_private.list_items a join bubble_private.list_items b
        on b.bubble_id = a.bubble_id and b.category = a.category and b.id > a.id
      where a.bubble_id = p_bubble and not exists (select from bubble_private.questions q where q.bubble_id = p_bubble
        and least(q.item_a, q.item_b) = a.id and greatest(q.item_a, q.item_b) = b.id)
      order by abs(ln(a.score) - ln(b.score)), md5(a.id::text || b.id::text || today) limit 1;
    if found then
      insert into bubble_private.questions (bubble_id, day, kind, prompt, option_a, option_b, item_a, item_b)
        values (p_bubble, today, 'list', 'You can only keep one.', first_item.a_title, first_item.b_title, first_item.a, first_item.b)
        returning id into qid;
      return qid;
    end if;
  end if;

  -- One this bubble hasn't had; once they run out, the one it had longest ago.
  select k.* into bank from bubble_private.question_bank k
    left join lateral (select max(q.day) as last from bubble_private.questions q
      where q.bubble_id = p_bubble and q.bank_id = k.id) used on true
    where k.kind = 'either' or people >= 3
    order by used.last nulls first, md5(p_bubble::text || k.id) limit 1;
  insert into bubble_private.questions (bubble_id, day, kind, prompt, option_a, option_b, bank_id)
    values (p_bubble, today, bank.kind, bank.prompt, bank.option_a, bank.option_b, bank.id) returning id into qid;
  return qid;
end $$;

-- A question as one member sees it. `answers` stays null until they have answered, or the day is over.
create function bubble_private.question_json(p_question uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  with q as (select * from bubble_private.questions x where x.id = p_question),
    given as (select coalesce(a.chosen_user::text, a.choice) as key, a.user_id, p.display_name, a.answered_at
      from bubble_private.question_answers a join bubble_private.profiles p on p.user_id = a.user_id
      where a.question_id = p_question
        and bubble_private.is_active_member((select bubble_id from q), a.user_id)
        and not bubble_private.is_blocked(p_viewer, a.user_id)
        and (a.chosen_user is null or not bubble_private.is_blocked(p_viewer, a.chosen_user)))
  select jsonb_build_object('id', q.id, 'bubbleId', q.bubble_id, 'day', q.day,
    'open', coalesce(q.day = bubble_private.question_day(q.bubble_id), false), 'kind', q.kind, 'prompt', q.prompt,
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
        or q.day < bubble_private.question_day(q.bubble_id)
      then coalesce((select jsonb_agg(jsonb_build_object('key', g.key, 'userId', g.user_id, 'displayName', g.display_name)
        order by g.answered_at, g.user_id) from given g), '[]'::jsonb) end)
  from q;
$$;

-- Whether a member may see a question at all: never one written by somebody they have blocked, nor one about something
-- that person put on the List.
create function bubble_private.can_see_question(p_question uuid, p_viewer uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.questions q join bubble_private.bubbles b on b.id = q.bubble_id and b.status = 'active'
    where q.id = p_question and q.day is not null and bubble_private.is_active_member(q.bubble_id, p_viewer)
      and (q.author_id is null or not bubble_private.is_blocked(p_viewer, q.author_id))
      and not exists (select from bubble_private.list_items i where i.id in (q.item_a, q.item_b)
        and bubble_private.is_blocked(p_viewer, i.added_by)));
$$;

create function bubble_private.answers_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  select q.bubble_id into bid from bubble_private.questions q
    where q.id = case when tg_op = 'DELETE' then old.question_id else new.question_id end;
  if bid is not null then perform bubble_private.signal_bubble(bid, 'question'); end if;
  return null;
end $$;
create trigger question_answers_changed after insert or delete on bubble_private.question_answers
  for each row execute function bubble_private.answers_changed();
create trigger questions_removed after delete on bubble_private.questions
  for each row execute function bubble_private.signal_change('question');

-- The daily question: client RPCs --------------------------------------------------------------------------------------

-- Today's question in each of your bubbles, or in one. p_zone is this phone's time zone; it sets a bubble's day the
-- first time anyone asks and is ignored after that.
create function public.list_questions(p_zone text default null, p_bubble uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid; qid uuid; result jsonb := '[]'::jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_bubble is not null then perform bubble_private.require_member(p_bubble); end if;
  for bid in select m.bubble_id from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
      where m.user_id = uid and m.status = 'active' and (p_bubble is null or m.bubble_id = p_bubble) order by m.bubble_id loop
    qid := bubble_private.ensure_question(bid, p_zone);
    if qid is not null and bubble_private.can_see_question(qid, uid) then
      result := result || bubble_private.question_json(qid, uid);
    end if;
  end loop;
  return result;
end $$;

-- Earlier questions, newest first, with what everyone said. Pass the last day back for more.
create function public.list_past_questions(p_bubble uuid, p_before date default null, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); today date;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  today := bubble_private.question_day(p_bubble);
  return coalesce((select jsonb_agg(bubble_private.question_json(x.id, uid) order by x.day desc) from (
    select q.id, q.day from bubble_private.questions q
      where q.bubble_id = p_bubble and q.day < least(today, coalesce(p_before, today)) and bubble_private.can_see_question(q.id, uid)
        -- Days before you joined, and days nobody answered, have nothing to show you.
        and q.day >= (select (m.joined_at - interval '1 day')::date from bubble_private.members m where m.bubble_id = p_bubble and m.user_id = uid and m.status = 'active')
        and exists (select from bubble_private.question_answers a where a.question_id = q.id)
      order by q.day desc limit least(greatest(coalesce(p_limit, 20), 1), 50)) x), '[]'::jsonb);
end $$;

-- p_key is a person's id for a question about a friend, and 'a' or 'b' for the others. The first answer stands, as
-- giving it shows you everyone else's; answering again returns the question as it is.
create function public.answer_question(p_question uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); q bubble_private.questions; person uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if not bubble_private.can_see_question(p_question, uid) then raise exception 'Question not found.'; end if;
  select * into q from bubble_private.questions x where x.id = p_question;
  if q.day <> bubble_private.question_day(q.bubble_id) then raise exception 'Choose today’s question. This one has closed.'; end if;
  if q.kind = 'who' then
    select m.user_id into person from bubble_private.members m where m.bubble_id = q.bubble_id and m.status = 'active'
      and m.user_id::text = p_key and not bubble_private.is_blocked(uid, m.user_id);
    if person is null then raise exception 'Choose someone in this bubble.'; end if;
  elsif p_key is null or p_key not in ('a', 'b') then raise exception 'Choose one of the two.'; end if;
  insert into bubble_private.question_answers (question_id, user_id, chosen_user, choice)
    values (q.id, uid, person, case when person is null then p_key end) on conflict do nothing;
  if found and q.kind = 'list' and q.item_a is not null and q.item_b is not null then
    perform bubble_private.record_pick(uid, case p_key when 'a' then q.item_a else q.item_b end,
      case p_key when 'a' then q.item_b else q.item_a end);
  end if;
  return bubble_private.question_json(q.id, uid);
end $$;

-- A member's own question. It waits its turn and is asked on the next free day. Returns how many are ahead of it.
create function public.write_question(p_bubble uuid, p_kind text, p_prompt text, p_request uuid, p_option_a text default null,
  p_option_b text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; output jsonb; new_id uuid; ahead integer;
  words text := regexp_replace(btrim(coalesce(p_prompt, '')), '\s+', ' ', 'g'); a text := btrim(coalesce(p_option_a, '')); b text := btrim(coalesce(p_option_b, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if p_kind is null or p_kind not in ('who', 'either') then raise exception 'Choose how people answer.'; end if;
  if length(words) not between 1 and 120 then raise exception 'Use 1–120 characters for the question.'; end if;
  if p_kind = 'either' and (length(a) not between 1 and 80 or length(b) not between 1 and 80) then
    raise exception 'Use 1–80 characters for each choice.'; end if;
  if p_kind = 'either' and lower(a) = lower(b) then raise exception 'Choose two different answers.'; end if;
  select * into claim from bubble_private.claim_request('write_question', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'prompt', words, 'a', a, 'b', b));
  if claim.replay then return claim.stored; end if;
  perform bubble_private.lock_bubble(p_bubble);
  select count(*) into ahead from bubble_private.questions q where q.bubble_id = p_bubble and q.day is null;
  if ahead >= 14 or (select count(*) from bubble_private.questions q where q.bubble_id = p_bubble and q.day is null and q.author_id = uid) >= 5 then
    raise exception 'Keep the line short: some questions are still waiting to be asked.'; end if;
  insert into bubble_private.questions (bubble_id, kind, prompt, option_a, option_b, author_id)
    values (p_bubble, p_kind, words, case when p_kind = 'either' then a end, case when p_kind = 'either' then b end, uid)
    returning id into new_id;
  output := jsonb_build_object('id', new_id, 'ahead', ahead);
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'write_question' and request_id = p_request;
  return output;
end $$;

-- Takes back a question somebody wrote: its author, or a bubble admin, who can also drop one made from the List. If it
-- was today's, another takes its place.
create function public.remove_question(p_question uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); q bubble_private.questions;
begin
  perform bubble_private.verified_email();
  select * into q from bubble_private.questions x where x.id = p_question;
  if q.id is null or (q.author_id is null and q.kind <> 'list') or not bubble_private.is_active_member(q.bubble_id, uid) then
    raise exception 'Question not found.'; end if;
  if q.author_id is distinct from uid and not bubble_private.is_admin(q.bubble_id, uid) then
    raise exception 'Only a bubble admin or whoever wrote it can remove a question.'; end if;
  delete from bubble_private.questions where id = p_question;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.get_list(uuid), public.add_list_item(uuid, text, text, uuid), public.remove_list_item(uuid),
  public.next_list_pair(uuid, text, uuid, uuid[]), public.pick_list_item(uuid, uuid), public.list_questions(text, uuid),
  public.list_past_questions(uuid, date, integer), public.answer_question(uuid, text),
  public.write_question(uuid, text, text, uuid, text, text), public.remove_question(uuid) from public, anon, authenticated;
grant execute on function public.get_list(uuid), public.add_list_item(uuid, text, text, uuid), public.remove_list_item(uuid),
  public.next_list_pair(uuid, text, uuid, uuid[]), public.pick_list_item(uuid, uuid), public.list_questions(text, uuid),
  public.list_past_questions(uuid, date, integer), public.answer_question(uuid, text),
  public.write_question(uuid, text, text, uuid, text, text), public.remove_question(uuid) to authenticated;
commit;
