begin;

-- A reminder in the evening for anyone who has not played today's round yet. It is a notification of its own kind so it
-- follows mute, can be read in the app and is cancelled if they play before the push goes out.

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'mention', 'chat', 'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album', 'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge', 'game'));

-- True while this person still has today's round to play. "Today" is the bubble's own day.
create function bubble_private.game_waiting(p_game uuid, p_user uuid, p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from bubble_private.games g
    join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
    join bubble_private.members m on m.bubble_id = g.bubble_id and m.user_id = p_user and m.status = 'active'
    cross join lateral (select (p_now at time zone coalesce(b.question_zone, 'UTC'))::date as today) d
    where g.id = p_game and g.status = 'active' and d.today between g.starts_on and g.ends_on
      and not exists (select from bubble_private.game_checkins c where c.game_id = g.id and c.user_id = p_user and c.day = d.today)
      and not exists (select from bubble_private.game_questions q join bubble_private.game_answers a on a.question_id = q.id
        where q.game_id = g.id and q.day = d.today and a.user_id = p_user))
$$;

create function bubble_private.send_game_reminders(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; made integer := 0;
begin
  for r in select g.id as game_id, g.bubble_id, m.user_id, h.here::date as day
      from bubble_private.games g
      join bubble_private.bubbles b on b.id = g.bubble_id and b.status = 'active'
      join bubble_private.members m on m.bubble_id = g.bubble_id and m.status = 'active'
      cross join lateral (select p_now at time zone coalesce(b.question_zone, 'UTC') as here) h
      where g.status = 'active' and h.here::time >= '18:00' and h.here::time < '22:00'
        and bubble_private.game_waiting(g.id, m.user_id, p_now) loop
    if not exists (select from bubble_private.notifications n where n.user_id = r.user_id and n.dedupe_key = 'game:' || r.game_id || ':' || r.day) then
      perform bubble_private.notify(r.user_id, 'game', 'game:' || r.game_id || ':' || r.day, null, false, r.bubble_id, null, null, null, null, null, null, r.game_id::text);
      made := made + 1;
    end if;
  end loop;
  return made;
end $$;

-- The visibility and push wording functions are long, so each gets one exact addition rather than a rewrite.
do $$
declare src text; fixed text;
begin
  src := pg_get_functiondef('bubble_private.notification_visible(bubble_private.notifications)'::regprocedure);
  fixed := replace(src, E'    else false\n', E'    when ''game'' then bubble_private.game_waiting(n.detail::uuid, n.user_id)\n    else false\n');
  if fixed = src then raise exception 'notification_visible changed shape'; end if;
  execute fixed;

  src := pg_get_functiondef('public.claim_push_jobs(integer)'::regprocedure);
  fixed := replace(src, E'        when ''nudge'' then ''You asked me to remind you.''\n',
    E'        when ''nudge'' then ''You asked me to remind you.''\n        when ''game'' then ''Today’s round is waiting for you.''\n');
  fixed := replace(fixed, '''thread'', ''suggested'', ''suggestion_yes'') then n.bubble_id end', '''thread'', ''suggested'', ''suggestion_yes'', ''game'') then n.bubble_id end');
  if fixed = src or position('''game'') then n.bubble_id' in fixed) = 0 or position('Today’s round' in fixed) = 0 then
    raise exception 'claim_push_jobs changed shape';
  end if;
  execute fixed;
end $$;

revoke all on function bubble_private.game_waiting(uuid, uuid, timestamptz), bubble_private.send_game_reminders(timestamptz) from public, anon, authenticated;
revoke all on function bubble_private.notification_visible(bubble_private.notifications) from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-game-reminders', '*/15 * * * *', 'select bubble_private.send_game_reminders()');
  end if;
end $$;

commit;
