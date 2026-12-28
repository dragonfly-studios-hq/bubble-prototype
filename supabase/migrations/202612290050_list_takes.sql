-- The List shows what people said about each thing: their cards, with the rating, the words and the photos.
-- Photos from cards live there, and albums hold only what was taken at a plan.

drop function public.list_update_photos(uuid);

create or replace function bubble_private.list_item_json(r record, p_viewer uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  return jsonb_build_object('id', r.id, 'category', r.category, 'title', r.title, 'rank', r.place, 'picks', r.picks,
    'wins', r.wins, 'postId', r.post_id, 'createdAt', r.created_at, 'takes', '[]'::jsonb, 'addedBy', jsonb_build_object('userId', r.added_by,
      'displayName', (select p.display_name from bubble_private.profiles p where p.user_id = r.added_by)));
end $$;

-- Each thing's cards, newest first: the one that put it on the List, and any other with the same name in the same ranking.
create function bubble_private.list_takes(p_bubble uuid, p_viewer uuid) returns table (item_id uuid, takes jsonb)
language sql stable set search_path = '' as $$
  with cards as materialized (
    select p.id, p.author_id, p.body, p.created_at, a.title, bubble_private.list_category(a.activity_type) category
      from bubble_private.posts p join bubble_private.activities a on a.post_id = p.id
      where p.bubble_id = p_bubble and a.activity_type <> 'ask' and not bubble_private.is_blocked(p_viewer, p.author_id)),
  found as (
    select i.id item_id, c.id post_id from bubble_private.list_items i
      join cards c on c.category = i.category and lower(btrim(c.title)) = lower(btrim(i.title)) where i.bubble_id = p_bubble
    union
    select i.id, c.id from bubble_private.list_items i join cards c on c.id = i.post_id where i.bubble_id = p_bubble)
  select f.item_id, jsonb_agg(jsonb_build_object('postId', c.id, 'body', c.body, 'createdAt', c.created_at,
      'rating', (select r.rating from bubble_private.recommendations r where r.post_id = c.id),
      'by', jsonb_build_object('userId', c.author_id, 'displayName',
        (select w.display_name from bubble_private.profiles w where w.user_id = c.author_id)),
      'attachments', coalesce((select jsonb_agg(bubble_private.media_json(m) order by t.position)
        from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id where t.post_id = c.id), '[]'::jsonb))
      order by c.created_at desc, c.id)
    from found f join cards c on c.id = f.post_id group by f.item_id;
$$;
revoke all on function bubble_private.list_takes(uuid, uuid) from public, anon, authenticated;

create or replace function public.get_list(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(bubble_private.list_item_json(r, uid) || jsonb_build_object('takes', coalesce(t.takes, '[]'::jsonb))
      order by r.category, r.place nulls last, r.created_at desc, r.id)
    from bubble_private.list_rows(p_bubble, uid) r left join bubble_private.list_takes(p_bubble, uid) t on t.item_id = r.id), '[]'::jsonb);
end $$;
