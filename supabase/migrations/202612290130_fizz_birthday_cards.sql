-- Fizz and the cards it posts in a bubble (#107). Fizz is the bubble's own assistant: a profile that is never a member
-- and never signs in. A card is a chat message from Fizz, so replying (a thread) and reacting (the full reaction set)
-- are the chat's own. The first card is the birthday card; the games' winner card (#98) uses the same table.
begin;

create function bubble_private.fizz_id() returns uuid
language sql immutable set search_path = '' as $$ select '00000000-0000-4000-8000-000000000f12'::uuid $$;

insert into auth.users (id, email, email_confirmed_at)
  values (bubble_private.fizz_id(), 'fizz@bubbled.invalid', now()) on conflict (id) do nothing;
insert into bubble_private.profiles (user_id, display_name)
  values (bubble_private.fizz_id(), 'Fizz') on conflict (user_id) do nothing;

create table bubble_private.bubble_cards (
  message_id uuid primary key references bubble_private.chat_messages on delete cascade,
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  kind text not null check (kind in ('birthday', 'winner')),
  -- Whose birthday it is.
  subject_id uuid references bubble_private.profiles on delete cascade,
  year integer,
  created_at timestamptz not null default now()
);
create unique index bubble_cards_birthday_once on bubble_private.bubble_cards (bubble_id, subject_id, year) where kind = 'birthday';
create index bubble_cards_bubble_idx on bubble_private.bubble_cards (bubble_id, created_at desc);
alter table bubble_private.bubble_cards enable row level security;
revoke all on bubble_private.bubble_cards from public, anon, authenticated;

-- Says something in a bubble's chat as Fizz, and makes it a card. Nothing is pushed: it is there when you open the bubble.
create function bubble_private.fizz_card(p_bubble uuid, p_kind text, p_body text, p_subject uuid, p_year integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare next_seq bigint; mid uuid;
begin
  insert into bubble_private.bubble_chats (bubble_id, last_seq) values (p_bubble, 1)
    on conflict (bubble_id) do update set last_seq = bubble_private.bubble_chats.last_seq + 1
    returning last_seq into next_seq;
  insert into bubble_private.chat_messages (bubble_id, seq, sender_id, body)
    values (p_bubble, next_seq, bubble_private.fizz_id(), p_body) returning id into mid;
  insert into bubble_private.bubble_cards (message_id, bubble_id, kind, subject_id, year) values (mid, p_bubble, p_kind, p_subject, p_year);
  return mid;
end $$;

-- A card for each member whose birthday it is, from 9:00 in the bubble's time zone, once a year. Someone who hides their
-- birthday has no row in birthdays, so gets no card. February 29 counts as the 28th in other years.
create function bubble_private.post_birthday_cards(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; made integer := 0;
begin
  for r in select b.id as bubble_id, d.user_id as person, pr.display_name as name, extract(year from h.here)::integer as yr
      from bubble_private.birthdays d
      join bubble_private.profiles pr on pr.user_id = d.user_id
      join bubble_private.members m on m.user_id = d.user_id and m.status = 'active'
      join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
      cross join lateral (select p_now at time zone coalesce(b.question_zone, 'UTC') as here) h
      where h.here::time >= '09:00' and h.here::time < '21:00' and not bubble_private.is_merge(b.id)
        and (d.month, d.day) in ((extract(month from h.here)::integer, extract(day from h.here)::integer),
          (case when extract(month from h.here) = 2 and extract(day from h.here) = 28 and extract(day from h.here + interval '1 day') = 1 then 2 end, 29))
        and not exists (select from bubble_private.bubble_cards c
          where c.bubble_id = b.id and c.kind = 'birthday' and c.subject_id = d.user_id and c.year = extract(year from h.here)::integer) loop
    perform bubble_private.fizz_card(r.bubble_id, 'birthday', 'It’s ' || r.name || '’s birthday today 🎂 Say something nice.', r.person, r.yr);
    made := made + 1;
  end loop;
  return made;
end $$;

-- The cards worth showing at the top of a bubble: this week's, newest first.
create function public.list_bubble_cards(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'subjectId', c.subject_id,
      'message', bubble_private.chat_message_json(c.message_id, uid)) order by c.created_at desc, c.message_id)
    from (select * from bubble_private.bubble_cards where bubble_id = p_bubble and created_at > now() - interval '7 days'
      order by created_at desc, message_id limit 10) c), '[]'::jsonb);
end $$;

revoke all on function bubble_private.fizz_id(), bubble_private.fizz_card(uuid, text, text, uuid, integer),
  bubble_private.post_birthday_cards(timestamptz), public.list_bubble_cards(uuid) from public, anon, authenticated;
grant execute on function public.list_bubble_cards(uuid) to authenticated;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-birthday-cards', '*/5 * * * *', 'select bubble_private.post_birthday_cards()');
  end if;
end $$;

commit;
