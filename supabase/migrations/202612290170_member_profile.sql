-- A member's profile card: when you connected, whether you've muted them, and reporting a person.
--
-- Muting a person only quiets them: no notifications or pushes from what they do. Everything else stays as it was, and
-- they are never told. Blocking is the stronger step and already exists.
begin;

create table bubble_private.person_mutes (
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  muted_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_id),
  check (user_id <> muted_id)
);
alter table bubble_private.person_mutes enable row level security;
revoke all on bubble_private.person_mutes from public, anon, authenticated;

-- Notifications from someone you have muted stay out of the list, the count and the pushes, all of which ask this function.
alter function bubble_private.notification_visible(bubble_private.notifications) rename to notification_visible_base;
create function bubble_private.notification_visible(n bubble_private.notifications) returns boolean
language sql stable security definer set search_path = '' as $$
  select bubble_private.notification_visible_base(n)
    and not exists (select from bubble_private.person_mutes m where m.user_id = n.user_id and m.muted_id = n.actor_id);
$$;

create function public.set_person_mute(p_user uuid, p_muted boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_muted is null then raise exception 'Choose mute or unmute.'; end if;
  if p_user is null or p_user = uid then raise exception 'Choose someone else to mute.'; end if;
  if p_muted then
    if not bubble_private.connected(uid, p_user) or bubble_private.is_blocked(uid, p_user) then raise exception 'Person not found.'; end if;
    insert into bubble_private.person_mutes (user_id, muted_id) values (uid, p_user) on conflict do nothing;
  else
    delete from bubble_private.person_mutes where user_id = uid and muted_id = p_user;
  end if;
  return jsonb_build_object('userId', p_user, 'mutedByMe', p_muted);
end $$;

-- A person can be reported, to the operator's queue: it belongs to no bubble they share.
alter table bubble_private.reports drop constraint reports_kind_check, drop constraint reports_place_check;
alter table bubble_private.reports
  add constraint reports_kind_check check (kind in ('post', 'reply', 'message', 'chat', 'list', 'question', 'words', 'need',
    'thanks', 'lore', 'event', 'picture', 'introduction', 'merge_ask', 'person')),
  add constraint reports_place_check check ((kind in ('message', 'introduction', 'merge_ask', 'person')) = (bubble_id is null));

create function public.report_person(p_user uuid, p_reason text, p_detail text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rkey text; rid uuid; note text := btrim(coalesce(p_detail, '')); who text;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'other') then raise exception 'Choose a reason.'; end if;
  if length(note) > 500 then raise exception 'Use up to 500 characters of detail.'; end if;
  if p_user = uid then raise exception 'You can’t report yourself.'; end if;
  select display_name into who from bubble_private.profiles where user_id = p_user;
  if who is null or not bubble_private.connected(uid, p_user) or bubble_private.is_blocked(uid, p_user) then raise exception 'Person not found.'; end if;

  rkey := 'person:' || p_user;
  select x.id into rid from bubble_private.reports x where x.reporter_id = uid and x.target_key = rkey and x.status = 'open';
  if rid is not null then return jsonb_build_object('id', rid, 'status', 'received'); end if;
  if (select count(*) from bubble_private.reports x where x.reporter_id = uid and x.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have sent a lot of reports today. Try again tomorrow.'; end if;
  insert into bubble_private.reports (kind, reporter_id, author_id, bubble_id, words_id, target_key, reason, detail, excerpt)
    values ('person', uid, p_user, null, p_user, rkey, p_reason, note, left(who, 300))
    returning id into rid;
  return jsonb_build_object('id', rid, 'status', 'received');
end $$;

-- get_person, plus when the two of you connected and whether you have muted them. The original moves out of the API.
alter function public.get_person(uuid) set schema bubble_private;
alter function bubble_private.get_person(uuid) rename to get_person_base;
revoke all on function bubble_private.get_person_base(uuid) from public, anon, authenticated;

create function public.get_person(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); base jsonb; since timestamptz;
begin
  base := bubble_private.get_person_base(p_user);
  if p_user = uid then return base || jsonb_build_object('connectedSince', null, 'mutedByMe', false); end if;
  -- The first of: both being in a bubble together (the later of the two joining), or an introduction that was accepted.
  select least(
      (select min(greatest(a.joined_at, b.joined_at)) from bubble_private.members a
        join bubble_private.members b on b.bubble_id = a.bubble_id and b.user_id = p_user and b.status = 'active'
        join bubble_private.bubbles x on x.id = a.bubble_id and x.status = 'active' and not bubble_private.is_merge(x.id)
        where a.user_id = uid and a.status = 'active'),
      (select c.created_at from bubble_private.connections c where c.user_a = least(uid, p_user) and c.user_b = greatest(uid, p_user)))
    into since;
  return base || jsonb_build_object('connectedSince', since,
    'mutedByMe', exists (select from bubble_private.person_mutes m where m.user_id = uid and m.muted_id = p_user));
end $$;
revoke all on function public.get_person(uuid), public.set_person_mute(uuid, boolean), public.report_person(uuid, text, text) from public, anon;
grant execute on function public.get_person(uuid), public.set_person_mute(uuid, boolean), public.report_person(uuid, text, text) to authenticated;

commit;
