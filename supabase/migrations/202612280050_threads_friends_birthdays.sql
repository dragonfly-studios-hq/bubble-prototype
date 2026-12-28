begin;

-- Threads in the chat, bringing a friend in, birthdays and reminders.

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'chat', 'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album',
    'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge'));

-- Threads ------------------------------------------------------------------------------------------------------------

alter table bubble_private.chat_messages add column thread_root uuid references bubble_private.chat_messages(id) on delete set null;
create index chat_messages_thread on bubble_private.chat_messages (thread_root, seq) where thread_root is not null;
-- Answers so far join the thread of whatever they led back to.
with recursive up as (
  select c.id, c.reply_to as top from bubble_private.chat_messages c where c.reply_to is not null
  union all
  select up.id, p.reply_to from up join bubble_private.chat_messages p on p.id = up.top where p.reply_to is not null)
update bubble_private.chat_messages c set thread_root = up.top from up
  where up.id = c.id and not exists (select from bubble_private.chat_messages p where p.id = up.top and p.reply_to is not null);

-- Whether a message shows in its thread and not in the chat. Without the first message there is no thread to open, so its
-- answers stay in the chat.
create function bubble_private.in_thread(p_message bubble_private.chat_messages, p_viewer uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_message.thread_root is not null and exists (select from bubble_private.chat_messages r
    where r.id = p_message.thread_root and bubble_private.can_read_chat(r, p_viewer));
$$;

create function bubble_private.thread_json(p_root uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case when count(*) > 0 then jsonb_build_object('count', count(*), 'lastAt', max(c.created_at),
    'people', (select jsonb_agg(bubble_private.person_json(w.sender_id) order by w.last desc) from (
      select x.sender_id, max(x.seq) last from bubble_private.chat_messages x
        where x.thread_root = p_root and bubble_private.can_read_chat(x, p_viewer) group by x.sender_id order by max(x.seq) desc limit 3) w)) end
  from bubble_private.chat_messages c where c.thread_root = p_root and bubble_private.can_read_chat(c, p_viewer);
$$;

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

CREATE OR REPLACE FUNCTION public.send_chat(p_bubble uuid, p_body text, p_request uuid, p_reply_to uuid DEFAULT NULL::uuid, p_media uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare claim record; output jsonb; msg bubble_private.chat_messages; original bubble_private.chat_messages; root uuid; next_seq bigint;
  uid uuid := auth.uid(); new_body text := btrim(coalesce(p_body, '')); media uuid[] := coalesce(p_media, '{}');
  media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
    raise exception 'Use 1–2000 characters for a message.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files in a message.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  select * into claim from bubble_private.claim_request('send_chat', p_request,
    jsonb_build_object('bubble', p_bubble, 'body', new_body, 'replyTo', p_reply_to, 'media', to_jsonb(media)));
  if claim.replay then return claim.stored; end if;

  if p_reply_to is not null then
    original := bubble_private.require_chat_message(p_reply_to);
    if original.bubble_id <> p_bubble then raise exception 'Message not found.'; end if;
    -- Answering inside a thread stays in it, so a thread is only ever one deep.
    root := coalesce(original.thread_root, original.id);
  end if;
  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = uid and m.bubble_id = p_bubble and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;

  insert into bubble_private.bubble_chats (bubble_id, last_seq) values (p_bubble, 1)
    on conflict (bubble_id) do update set last_seq = bubble_private.bubble_chats.last_seq + 1
    returning last_seq into next_seq;
  insert into bubble_private.chat_messages (bubble_id, seq, sender_id, body, is_answer, reply_to, thread_root)
    values (p_bubble, next_seq, uid, new_body, p_reply_to is not null, p_reply_to, root) returning * into msg;
  insert into bubble_private.attachments (media_id, chat_message_id, position)
    select t.id, msg.id, (t.n - 1)::smallint from unnest(media) with ordinality as t(id, n);
  -- Writing in a chat means you have seen it.
  insert into bubble_private.chat_reads (bubble_id, user_id, read_seq) values (p_bubble, uid, next_seq)
    on conflict (bubble_id, user_id) do update set read_seq = greatest(bubble_private.chat_reads.read_seq, excluded.read_seq);

  output := bubble_private.chat_message_json(msg.id, uid);
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'send_chat' and request_id = p_request;
  return output;
end $function$;

CREATE OR REPLACE FUNCTION public.get_chat(p_bubble uuid, p_before bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 40), 1), 100); page jsonb; oldest bigint;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  select coalesce(jsonb_agg(bubble_private.chat_message_json(x.id, uid) order by x.seq desc), '[]'::jsonb), min(x.seq)
    into page, oldest
    from (select c.id, c.seq from bubble_private.chat_messages c
      where c.bubble_id = p_bubble and (p_before is null or c.seq < p_before) and bubble_private.can_read_chat(c, uid) and not bubble_private.in_thread(c, uid)
      order by c.seq desc limit lim) x;
  return jsonb_build_object('messages', page,
    'nextBefore', case when exists (select from bubble_private.chat_messages c
      where c.bubble_id = p_bubble and c.seq < oldest and bubble_private.can_read_chat(c, uid) and not bubble_private.in_thread(c, uid)) then oldest end,
    -- The last thing said anywhere in the chat, threads included, so reading the chat clears its count.
    'newestSeq', coalesce((select max(c.seq) from bubble_private.chat_messages c where c.bubble_id = p_bubble and bubble_private.can_read_chat(c, uid)), 0),
    'readSeq', coalesce((select r.read_seq from bubble_private.chat_reads r where r.bubble_id = p_bubble and r.user_id = uid), 0),
    'unread', bubble_private.chat_unread(p_bubble, uid));
end $function$;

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
  elsif tg_op = 'INSERT' then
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

-- A thread, oldest first. Opening it reads its notification.
create function public.get_thread(p_message uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); msg bubble_private.chat_messages; root uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  msg := bubble_private.require_chat_message(p_message);
  root := coalesce(msg.thread_root, msg.id);
  update bubble_private.notifications set read_at = now()
    where user_id = uid and dedupe_key = 'thread:' || root and read_at is null;
  if found then perform bubble_private.signal_user(uid, 'notifications'); end if;
  return jsonb_build_object('rootId', root, 'bubbleId', msg.bubble_id,
    'messages', (select jsonb_agg(bubble_private.chat_message_json(x.id, uid) order by x.seq) from (
      select c.id, c.seq from bubble_private.chat_messages c
        where (c.id = root or c.thread_root = root) and bubble_private.can_read_chat(c, uid) order by c.seq desc limit 300) x));
end $$;

-- Bringing a friend in -------------------------------------------------------------------------------------------------

-- A suggestion can be a name and a reason, for someone who isn't here yet and whose email nobody has to know.
alter table bubble_private.referrals alter column email drop not null;
alter table bubble_private.referrals add column name text check (char_length(name) between 1 and 60);
alter table bubble_private.referrals add column why text not null default '' check (char_length(why) <= 140);
alter table bubble_private.referrals add constraint referrals_somebody check (email is not null or name is not null);

create function bubble_private.friend_joined(p_referral uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from bubble_private.invitations i where i.referral_id = p_referral and i.status = 'accepted');
$$;

-- Who a member came with: whoever suggested them, or whoever's invitation they accepted last.
create function bubble_private.brought_by(p_bubble uuid, p_user uuid) returns text
language sql stable set search_path = '' as $$
  select p.display_name from bubble_private.invitations i
    left join bubble_private.referrals r on r.id = i.referral_id
    join bubble_private.profiles p on p.user_id = coalesce(r.referred_by, i.invited_by)
    where i.bubble_id = p_bubble and i.responder_id = p_user and i.status = 'accepted' and p.user_id <> p_user
    order by i.resolved_at desc nulls last, i.id limit 1;
$$;

create function bubble_private.referral_made() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  for target in select m.user_id from bubble_private.members m
      where m.bubble_id = new.bubble_id and m.status = 'active' and m.role = 'admin' and m.user_id <> new.referred_by loop
    perform bubble_private.notify(target, 'suggested', 'suggested:' || new.id, null, false, new.bubble_id, new.referred_by,
      null, null, null, null, null, new.name);
  end loop;
  return null;
end $$;
create trigger referrals_notify after insert on bubble_private.referrals for each row execute function bubble_private.referral_made();

create function bubble_private.suggestions_json(p_bubble uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', coalesce(r.name, r.email), 'why', r.why,
      'status', case when bubble_private.friend_joined(r.id) then 'joined' else r.status end, 'canSend', r.status = 'approved' and r.email is null and not bubble_private.friend_joined(r.id))
      order by r.created_at desc, r.id), '[]'::jsonb)
    from (select * from bubble_private.referrals x where x.bubble_id = p_bubble and x.referred_by = p_viewer order by x.created_at desc limit 20) r;
$$;

create function public.list_suggestions(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return bubble_private.suggestions_json(p_bubble, auth.uid());
end $$;

create function public.suggest_friend(p_bubble uuid, p_name text, p_why text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); who text := btrim(coalesce(p_name, '')); reason text := btrim(coalesce(p_why, '')); claim record; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if char_length(who) not between 1 and 60 then raise exception 'Use 1–60 characters for their name.'; end if;
  if char_length(reason) > 140 then raise exception 'Use up to 140 characters for the reason.'; end if;
  select * into claim from bubble_private.claim_request('suggest_friend', p_request, jsonb_build_object('bubble', p_bubble, 'name', who, 'why', reason));
  if claim.replay then return claim.stored; end if;
  if (select count(*) from bubble_private.referrals where bubble_id = p_bubble and referred_by = uid and status = 'pending') >= 10
    then raise exception 'You have too many pending referrals. Wait for an admin to review them.'; end if;
  insert into bubble_private.referrals (bubble_id, referred_by, name, why) values (p_bubble, uid, who, reason);
  output := bubble_private.suggestions_json(p_bubble, uid);
  update bubble_private.request_keys set result = output where actor = uid and operation = 'suggest_friend' and request_id = p_request;
  return output;
end $$;

CREATE OR REPLACE FUNCTION public.review_referral(p_referral uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid uuid; ref record; issued jsonb;
begin
  perform bubble_private.verified_email();
  if p_decision not in ('approve', 'decline') then raise exception 'Choose approve or decline.'; end if;
  select bubble_id into bid from bubble_private.referrals where id = p_referral;
  if bid is null or not bubble_private.is_admin(bid, auth.uid()) then raise exception 'No referral available to review.'; end if;
  perform bubble_private.lock_bubble(bid);
  select * into ref from bubble_private.referrals where id = p_referral and status = 'pending' for update;
  if not found then raise exception 'No referral available to review.'; end if;
  if p_decision = 'approve' and ref.email is null then
    -- Whoever suggested them sends the link, since they are the one who knows them.
    issued := jsonb_build_object('status', 'approved');
    perform bubble_private.notify(ref.referred_by, 'suggestion_yes', 'suggestion_yes:' || ref.id, null, false, bid, auth.uid(), null, null, null, null, null, ref.name);
  elsif p_decision = 'approve' then
    issued := bubble_private.issue_invitation(bid, ref.email, auth.uid(), ref.id);
  end if;
  update bubble_private.referrals set status = case p_decision when 'approve' then 'approved' else 'declined' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = ref.id;
  return coalesce(issued, jsonb_build_object('status', 'declined'));
end $function$;

-- The link for a friend a host said yes to, for whoever suggested them. A new one replaces the last.
create function public.friend_link(p_referral uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ref bubble_private.referrals;
begin
  perform bubble_private.verified_email();
  select * into ref from bubble_private.referrals r where r.id = p_referral and r.referred_by = uid;
  if ref.id is null or ref.status <> 'approved' or ref.email is not null or not bubble_private.is_active_member(ref.bubble_id, uid)
      or not exists (select from bubble_private.bubbles b where b.id = ref.bubble_id and b.status = 'active') then
    raise exception 'No referral available to review.'; end if;
  perform bubble_private.lock_bubble(ref.bubble_id);
  if bubble_private.friend_joined(ref.id) then raise exception 'That person is already a member.'; end if;
  update bubble_private.invitations set status = 'revoked', resolved_at = now() where referral_id = ref.id and status = 'pending';
  return bubble_private.issue_invitation(ref.bubble_id, null, uid, ref.id);
end $$;

CREATE OR REPLACE FUNCTION bubble_private.bubble_json(p_bubble uuid, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
        jsonb_build_object('id', r.id, 'email', r.email, 'name', r.name, 'why', r.why, 'referredBy', rp.display_name, 'createdAt', r.created_at)
        order by r.created_at, r.id)
      from bubble_private.referrals r join bubble_private.profiles rp on rp.user_id = r.referred_by
      where r.bubble_id = b.id and r.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end)
  from bubble_private.bubbles b where b.id = p_bubble;
$function$;

-- Birthdays: a day and a month, never the year. People you share a bubble with see it and hear about it the day before. -----

create table bubble_private.birthdays (
  user_id uuid primary key references bubble_private.profiles(user_id) on delete cascade,
  month smallint not null check (month between 1 and 12),
  day smallint not null check (day between 1 and 31)
);
alter table bubble_private.birthdays enable row level security;

create function public.set_birthday(p_month integer, p_day integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_month is null then
    delete from bubble_private.birthdays where user_id = uid;
    return null;
  end if;
  if p_day is null or p_month not between 1 and 12
      or p_day not between 1 and (array[31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])[p_month] then raise exception 'Choose a real day.'; end if;
  insert into bubble_private.birthdays (user_id, month, day) values (uid, p_month, p_day)
    on conflict (user_id) do update set month = excluded.month, day = excluded.day;
  return jsonb_build_object('month', p_month, 'day', p_day);
end $$;

-- At 10:00 the day before, where the first bubble they share is. February 29 counts as the 28th in other years.
create function bubble_private.enqueue_birthdays(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare r record; made integer := 0;
begin
  for r in select distinct on (o.user_id, d.user_id) o.user_id target, d.user_id person, t.day::date as day
      from bubble_private.birthdays d
      join bubble_private.members m on m.user_id = d.user_id and m.status = 'active'
      join bubble_private.bubbles b on b.id = m.bubble_id and b.status = 'active'
      join bubble_private.members o on o.bubble_id = b.id and o.status = 'active' and o.user_id <> d.user_id
      cross join lateral (select p_now at time zone coalesce(b.question_zone, 'UTC') as here) h
      cross join lateral (select h.here::date + 1 as day) t
      where h.here::time >= '10:00' and h.here::time < '20:00' and not bubble_private.is_merge(b.id)
        and (d.month, d.day) in ((extract(month from t.day)::integer, extract(day from t.day)::integer),
          (case when extract(month from t.day) = 2 and extract(day from t.day) = 28 and extract(day from t.day + 1) = 1 then 2 end, 29))
        and not bubble_private.is_blocked(o.user_id, d.user_id)
      order by o.user_id, d.user_id, b.created_at loop
    perform bubble_private.notify(r.target, 'birthday', 'birthday:' || r.person || ':' || extract(year from r.day), null, false,
      null, r.person, null, null, null, null, null, null);
    made := made + 1;
  end loop;
  return made;
end $$;

-- Reminders you asked for ----------------------------------------------------------------------------------------------

create table bubble_private.nudges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  words text not null check (char_length(words) between 1 and 140),
  at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index nudges_due on bubble_private.nudges (at) where sent_at is null;
alter table bubble_private.nudges enable row level security;

create function public.list_nudges() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'words', g.words, 'at', g.at) order by g.at, g.id)
    from bubble_private.nudges g where g.user_id = auth.uid() and g.sent_at is null), '[]'::jsonb);
end $$;

create function public.set_nudge(p_words text, p_at timestamptz, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); said text := btrim(coalesce(p_words, '')); claim record; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if char_length(said) not between 1 and 140 then raise exception 'Use 1–140 characters for the reminder.'; end if;
  if p_at is null or p_at <= now() or p_at > now() + interval '1 year' then raise exception 'Choose a time in the next year.'; end if;
  select * into claim from bubble_private.claim_request('set_nudge', p_request, jsonb_build_object('words', said, 'at', p_at));
  if claim.replay then return claim.stored; end if;
  if (select count(*) from bubble_private.nudges where user_id = uid and sent_at is null) >= 50 then raise exception 'You have 50 reminders already. Remove one first.'; end if;
  insert into bubble_private.nudges (user_id, words, at) values (uid, said, p_at);
  output := public.list_nudges();
  update bubble_private.request_keys set result = output where actor = uid and operation = 'set_nudge' and request_id = p_request;
  return output;
end $$;

create function public.remove_nudge(p_nudge uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  delete from bubble_private.nudges where id = p_nudge and user_id = auth.uid();
  return public.list_nudges();
end $$;

create function bubble_private.send_nudges(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare g record; made integer := 0;
begin
  for g in update bubble_private.nudges set sent_at = p_now where sent_at is null and at <= p_now returning * loop
    perform bubble_private.notify(g.user_id, 'nudge', 'nudge:' || g.id, null, false, null, null, null, null, null, null, null, g.words);
    made := made + 1;
  end loop;
  return made;
end $$;

create or replace function public.get_person(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); shared uuid[]; own boolean := p_user = auth.uid(); been uuid[]; ran uuid[];
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_user is null or not exists (select from bubble_private.profiles where user_id = p_user) then raise exception 'Person not found.'; end if;
  -- A merge lasts a night, so it isn't something you share.
  select coalesce(array_agg(b.id), '{}') into shared from bubble_private.bubbles b
    where b.status = 'active' and not bubble_private.is_merge(b.id)
      and bubble_private.is_active_member(b.id, uid) and bubble_private.is_active_member(b.id, p_user);
  if not own and (bubble_private.is_blocked(uid, p_user)
      or not (cardinality(shared) > 0 or bubble_private.connected(uid, p_user))) then raise exception 'Person not found.'; end if;

  -- Nights that are over and that they were at: they checked in, hosted, or said yes.
  with nights as (select o.id from bubble_private.event_occurrences o
      where o.bubble_id = any(shared) and bubble_private.event_phase(o.id) = 'over'),
    there as (select n.id, x.user_id from nights n cross join (select unnest(array[uid, p_user]) user_id) x
      where bubble_private.is_host(n.id, x.user_id)
        or exists (select from bubble_private.event_arrivals a where a.occurrence_id = n.id and a.user_id = x.user_id)
        or exists (select from bubble_private.rsvps r where r.occurrence_id = n.id and r.user_id = x.user_id and r.response = 'yes'))
  select coalesce((select array_agg(distinct t.id) from there t where t.user_id = p_user
        and exists (select from there m where m.id = t.id and m.user_id = uid)), '{}'),
      coalesce((select array_agg(n.id) from nights n where bubble_private.is_host(n.id, p_user)), '{}')
    into been, ran;

  return bubble_private.person_json(p_user) || jsonb_build_object(
    'mine', own,
    'bubbles', coalesce((select jsonb_agg(b.id order by b.name, b.id) from bubble_private.bubbles b where b.id = any(shared)), '[]'::jsonb),
    'nights', cardinality(been),
    'hosted', cardinality(ran),
    'thanks', (select count(*) from bubble_private.event_thanks t where t.occurrence_id = any(ran) and not bubble_private.is_blocked(uid, t.user_id)),
    -- Only you see how many introductions of yours worked out.
    'introduced', case when own then (select count(*) from bubble_private.introductions i where i.introducer_id = uid and i.status = 'connected') end,
    'birthday', (select jsonb_build_object('month', d.month, 'day', d.day) from bubble_private.birthdays d
      where d.user_id = p_user and (own or cardinality(shared) > 0)),
    'broughtBy', coalesce((select jsonb_agg(jsonb_build_object('bubbleId', s.id, 'name', w.name) order by s.id)
      from unnest(shared) s(id) cross join lateral (select bubble_private.brought_by(s.id, p_user) name) w where w.name is not null), '[]'::jsonb),
    'introducedBy', bubble_private.introduction_json(uid, p_user) -> 'by',
    'last', (select jsonb_build_object('eventId', o.id, 'title', o.title, 'at', o.starts_at) from bubble_private.event_occurrences o
      where o.id = any(been) order by o.starts_at desc, o.id limit 1),
    'titles', coalesce((select jsonb_agg(jsonb_build_object('bubbleId', b.id, 'key', t.item ->> 'key', 'name', t.item ->> 'name') order by b.name, t.n)
      from bubble_private.bubbles b cross join lateral (select bubble_private.weeks_done(b.id) done) w
      cross join lateral jsonb_array_elements(case when w.done % 8 = 0 then '[]'::jsonb else bubble_private.titles_json(b.id, w.done) end) with ordinality t(item, n)
      where b.id = any(shared) and t.item -> 'holder' ->> 'userId' = p_user::text), '[]'::jsonb),
    -- Photos they took, the ones people chose as photo of the night first.
    'photos', coalesce((select jsonb_agg(bubble_private.media_json(f.media) order by f.picks desc, f.starts_at desc, f.position)
      from (select x.media, x.picks, x.position, o.starts_at from bubble_private.event_occurrences o
        cross join lateral bubble_private.album_files(o.id, uid) x
        where o.bubble_id = any(shared) and o.starts_at <= now() and (x.media).owner_id = p_user and (x.media).content_type <> 'video/mp4'
        order by x.picks desc, o.starts_at desc, x.position limit 5) f), '[]'::jsonb),
    -- Things they brought to a List that the group put on top.
    'finds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'category', r.category, 'bubbleId', r.bubble_id, 'rank', r.place)
        order by r.place, r.picks desc, r.id)
      from (select l.*, s.id bubble_id from unnest(shared) s(id) cross join lateral bubble_private.list_rows(s.id, uid) l
        where l.added_by = p_user and l.place <= 3 order by l.place, l.picks desc, l.id limit 4) r), '[]'::jsonb),
    'said', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'text', l.words, 'bubbleId', l.bubble_id) order by l.created_at desc, l.id)
      from (select l.id, coalesce(l.body, c.body) words, l.bubble_id, l.created_at from bubble_private.lore l
        left join bubble_private.chat_messages c on c.id = l.chat_message_id
        where l.bubble_id = any(shared) and l.said_by = p_user and coalesce(l.body, c.body, '') <> '' and bubble_private.can_see_lore(l, uid)
        order by l.created_at desc, l.id limit 3) l), '[]'::jsonb));
end $$;


CREATE OR REPLACE FUNCTION bubble_private.notification_visible(n bubble_private.notifications)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Only while you haven't added anything.
    when 'album' then exists (select from bubble_private.event_occurrences e join bubble_private.bubbles b on b.id = e.bubble_id and b.status = 'active'
        where e.id = n.event_id and e.status = 'confirmed')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
      and not bubble_private.has_added(n.event_id, n.user_id)
    when 'thread' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and exists (select from bubble_private.chat_messages c where c.id::text = n.detail and bubble_private.can_read_chat(c, n.user_id))
    when 'suggested' then bubble_private.is_admin(n.bubble_id, n.user_id) and exists (select from bubble_private.referrals r
      where 'suggested:' || r.id = n.dedupe_key and r.status = 'pending')
    when 'suggestion_yes' then bubble_private.is_active_member(n.bubble_id, n.user_id)
      and exists (select from bubble_private.referrals r where 'suggestion_yes:' || r.id = n.dedupe_key and not bubble_private.friend_joined(r.id))
    when 'birthday' then bubble_private.share_bubble(n.user_id, n.actor_id) and exists (select from bubble_private.birthdays d where d.user_id = n.actor_id)
    when 'nudge' then exists (select from bubble_private.nudges g where 'nudge:' || g.id = n.dedupe_key)
    else false
  end;
$function$;

CREATE OR REPLACE FUNCTION public.claim_push_jobs(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        when 'album' then 'Got photos from last night? Drop them in the album.'
        when 'event_created' then 'A new get-together was planned.'
        when 'thread' then 'Someone replied in a thread you’re in.'
        when 'suggested' then 'Someone wants to bring a friend in.'
        when 'suggestion_yes' then 'Your friend can come in. Send them the link.'
        when 'birthday' then 'It’s a friend’s birthday tomorrow.'
        when 'nudge' then 'You asked me to remind you.'
        else case n.detail when '1h' then 'A get-together starts within the hour.' else 'A get-together is coming up tomorrow.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind in ('chat', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_yes', 'merge_popped', 'thread', 'suggested', 'suggestion_yes') then n.bubble_id end,
        'messageId', case when n.kind = 'thread' then n.detail end,
        'eventId', case when n.kind in ('cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'album') then n.event_id end)));
  end loop;
  return result;
end $function$;

revoke all on table bubble_private.birthdays, bubble_private.nudges from public, anon, authenticated;
revoke all on function bubble_private.in_thread(bubble_private.chat_messages, uuid), bubble_private.thread_json(uuid, uuid),
  bubble_private.friend_joined(uuid), bubble_private.brought_by(uuid, uuid), bubble_private.referral_made(), bubble_private.suggestions_json(uuid, uuid),
  bubble_private.enqueue_birthdays(timestamptz), bubble_private.send_nudges(timestamptz) from public, anon, authenticated;
revoke all on function public.get_thread(uuid), public.list_suggestions(uuid), public.suggest_friend(uuid, text, text, uuid), public.friend_link(uuid),
  public.set_birthday(integer, integer), public.list_nudges(), public.set_nudge(text, timestamptz, uuid), public.remove_nudge(uuid) from public, anon, authenticated;
grant execute on function public.get_thread(uuid), public.list_suggestions(uuid), public.suggest_friend(uuid, text, text, uuid), public.friend_link(uuid),
  public.set_birthday(integer, integer), public.list_nudges(), public.set_nudge(text, timestamptz, uuid), public.remove_nudge(uuid) to authenticated;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('bubble-birthdays', '*/5 * * * *', 'select bubble_private.enqueue_birthdays()');
    perform cron.schedule('bubble-nudges', '* * * * *', 'select bubble_private.send_nudges()');
  end if;
end $$;
commit;
