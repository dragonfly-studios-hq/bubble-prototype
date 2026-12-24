-- Upcoming plans across all of a member's bubbles: confirmed gatherings that are not over yet, soonest first.
-- 'total' is how many there are in all, so Home can say there is more. The cursor is the start instant ('at')
-- and id of the last item received, as in list_events. Only current members of an active bubble see a gathering.
create function public.list_upcoming_plans(p_after_at timestamptz default null, p_after_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); rows jsonb; more boolean; total integer;
begin
  perform bubble_private.verified_email();
  if (p_after_at is null) <> (p_after_id is null) then raise exception 'Choose a complete cursor.'; end if;

  with mine as (
    select o.id, o.starts_at from bubble_private.event_occurrences o
    join bubble_private.members m on m.bubble_id = o.bubble_id and m.user_id = uid and m.status = 'active'
    join bubble_private.bubbles b on b.id = o.bubble_id and b.status = 'active'
    where o.status = 'confirmed' and o.starts_at + make_interval(mins => coalesce(o.duration_minutes, 0)) >= now())
  select (select count(*) from mine),
    (select coalesce(jsonb_agg(jsonb_build_object('at', x.starts_at, 'id', x.id) order by x.starts_at, x.id), '[]'::jsonb)
      from (select id, starts_at from mine
        where p_after_at is null or (starts_at, id) > (p_after_at, p_after_id)
        order by starts_at, id limit lim + 1) x)
    into total, rows;

  more := jsonb_array_length(rows) > lim;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(bubble_private.event_json((r ->> 'id')::uuid, uid, false) order by o), '[]'::jsonb)
      from jsonb_array_elements(rows) with ordinality t(r, o) where o <= lim),
    'nextCursor', case when more then rows -> (lim - 1) end,
    'total', total);
end $$;

revoke all on function public.list_upcoming_plans(timestamptz, uuid, integer) from public, anon;
grant execute on function public.list_upcoming_plans(timestamptz, uuid, integer) to authenticated;
