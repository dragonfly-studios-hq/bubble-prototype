begin;

-- Someone's page: what the two of you share, never more. It is put together from things people did, so there is
-- nothing to fill in. On your own page, "shared" is every bubble you are in.
create function public.get_person(p_user uuid) returns jsonb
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

revoke all on function public.get_person(uuid) from public, anon, authenticated;
grant execute on function public.get_person(uuid) to authenticated;
commit;
