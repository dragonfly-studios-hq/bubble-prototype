-- Mute for a while, not only for ever (#90). A mute can carry an end time; null still means until you turn it back on.
begin;

alter table bubble_private.mutes add column until timestamptz;

create or replace function bubble_private.is_muted(p_user uuid, p_bubble uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_bubble is not null and exists (select from bubble_private.mutes
    where user_id = p_user and bubble_id = p_bubble and (until is null or until > now()));
$$;

-- Same as before, but a mute that has run out is no longer listed.
create or replace function public.list_mutes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  return coalesce((select jsonb_agg(mu.bubble_id order by mu.created_at, mu.bubble_id)
    from bubble_private.mutes mu join bubble_private.bubbles b on b.id = mu.bubble_id and b.status = 'active'
    where mu.user_id = auth.uid() and bubble_private.is_active_member(mu.bubble_id, auth.uid())
      and (mu.until is null or mu.until > now())), '[]'::jsonb);
end $$;

-- Mutes one bubble you belong to for 1 to 720 hours, or until you turn it back on when p_hours is null.
-- Muting again changes the time. Returns {"muted": true, "until": ...}.
create function public.mute_bubble(p_bubble uuid, p_hours integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ends timestamptz;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_hours is not null and p_hours not between 1 and 720 then raise exception 'Use 1–720 hours to mute for.'; end if;
  if not bubble_private.is_active_member(p_bubble, uid)
      or not exists (select from bubble_private.bubbles where id = p_bubble and status = 'active') then
    raise exception 'Bubble not found.'; end if;
  ends := case when p_hours is null then null else now() + make_interval(hours => p_hours) end;
  insert into bubble_private.mutes (user_id, bubble_id, until) values (uid, p_bubble, ends)
    on conflict (user_id, bubble_id) do update set until = excluded.until, created_at = now();
  return jsonb_build_object('muted', true, 'until', ends);
end $$;

-- Whether you have this bubble muted right now, and until when (null for until you turn it back on).
create function public.get_mute(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare mu record;
begin
  perform bubble_private.verified_email();
  select * into mu from bubble_private.mutes
    where user_id = auth.uid() and bubble_id = p_bubble and (until is null or until > now());
  if not found then return jsonb_build_object('muted', false, 'until', null); end if;
  return jsonb_build_object('muted', true, 'until', mu.until);
end $$;

revoke all on function public.mute_bubble(uuid, integer), public.get_mute(uuid) from public, anon, authenticated;
grant execute on function public.mute_bubble(uuid, integer), public.get_mute(uuid) to authenticated;

commit;
