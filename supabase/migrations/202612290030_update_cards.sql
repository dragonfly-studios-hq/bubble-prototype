-- Cards made from the chat. Saying "I read Dune" can become a card in the chat: what it was, a few words, photos and how
-- much you'd recommend it. A card is a post, so it is in The Tea too, and what it names joins the right part of the List.

CREATE OR REPLACE FUNCTION bubble_private.is_activity_type(p_type text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select p_type in ('ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran',
    'live_music', 'cooked', 'did', 'ask');
$function$;

CREATE OR REPLACE FUNCTION bubble_private.list_category(p_activity text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when p_activity in ('ate', 'cooked') then 'food' when p_activity = 'watched' then 'watch' when p_activity = 'read' then 'books'
    when p_activity in ('listened', 'live_music') then 'music' when p_activity in ('went', 'hiked') then 'places' else 'other' end;
$function$;

alter table bubble_private.list_items drop constraint list_items_category_check;
alter table bubble_private.list_items add constraint list_items_category_check
  check (category in ('food', 'watch', 'books', 'music', 'places', 'other'));
-- Books already on the List move to their own ranking, unless someone has compared them where they are.
update bubble_private.list_items i set category = 'books'
  where i.category = 'other' and exists (select from bubble_private.activities a where a.post_id = i.post_id and a.activity_type = 'read')
    and not exists (select from bubble_private.list_picks k where i.id in (k.low_id, k.high_id));

CREATE OR REPLACE FUNCTION public.add_list_item(p_bubble uuid, p_category text, p_title text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid(); claim record; output jsonb; new_id uuid; name text := regexp_replace(btrim(coalesce(p_title, '')), '\s+', ' ', 'g');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if p_category is null or p_category not in ('food', 'watch', 'books', 'music', 'places', 'other') then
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
end $function$;

alter table bubble_private.chat_messages add column post_id uuid unique references bubble_private.posts(id) on delete cascade;

-- What a card in the chat shows.
create function bubble_private.update_json(p_post uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('postId', p.id, 'type', a.activity_type, 'title', a.title, 'body', p.body, 'rating', r.rating,
    'attachments', coalesce((select jsonb_agg(bubble_private.media_json(m) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id where t.post_id = p.id), '[]'::jsonb))
  from bubble_private.posts p join bubble_private.activities a on a.post_id = p.id
    left join bubble_private.recommendations r on r.post_id = p.id
  where p.id = p_post;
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
    'update', bubble_private.update_json(c.post_id),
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

CREATE OR REPLACE FUNCTION public.delete_chat_message(p_message uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare msg bubble_private.chat_messages;
begin
  perform bubble_private.verified_email();
  msg := bubble_private.require_chat_message(p_message);
  if msg.sender_id <> auth.uid() and not bubble_private.is_admin(msg.bubble_id, auth.uid()) then
    raise exception 'Only the author or a bubble admin can delete a message.'; end if;
  -- A card is its post, so both go together.
  delete from bubble_private.posts where id = msg.post_id;
  delete from bubble_private.chat_messages where id = p_message;
end $function$;

-- Puts a card in a bubble's chat. With p_from it is a copy of your own card from another bubble: the words come from
-- there, and only the photos, which belong to one bubble each, are sent again.
create function public.share_update(p_bubble uuid, p_request uuid, p_type text default null, p_title text default null,
  p_body text default '', p_rating smallint default null, p_media uuid[] default '{}', p_from uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; output jsonb; msg jsonb; source record; pid uuid; shared uuid; area text; name text;
  kind text := p_type; words text := p_body; stars smallint := p_rating;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  name := btrim(coalesce(p_title, ''));
  select * into claim from bubble_private.claim_request('share_update', p_request, jsonb_build_object('bubble', p_bubble,
    'type', p_type, 'title', name, 'body', btrim(coalesce(p_body, '')), 'rating', p_rating, 'media', to_jsonb(p_media), 'from', p_from));
  if claim.replay then return claim.stored; end if;

  if p_from is not null then
    perform bubble_private.post_bubble(p_from);
    select p.id, p.author_id, p.body, p.crosspost_id, a.activity_type, a.title, r.rating into source
      from bubble_private.posts p join bubble_private.activities a on a.post_id = p.id
        left join bubble_private.recommendations r on r.post_id = p.id
      where p.id = p_from for update of p;
    if source.id is null then raise exception 'Choose a post to share.'; end if;
    if source.author_id <> uid then raise exception 'Only the author can share this.'; end if;
    shared := coalesce(source.crosspost_id, source.id);
    update bubble_private.posts set crosspost_id = shared where id = source.id and crosspost_id is null;
    if exists (select from bubble_private.posts p where p.crosspost_id = shared and p.bubble_id = p_bubble) then
      raise exception 'Choose a bubble that doesn’t have it yet.'; end if;
    kind := source.activity_type; name := source.title; words := source.body; stars := source.rating;
  end if;
  if kind is null or kind = 'ask' then raise exception 'Choose what you did.'; end if;

  pid := (public.create_post(p_bubble, 'activity', words, p_request, kind, name, stars, p_media, shared) ->> 'id')::uuid;
  msg := public.send_chat(p_bubble, name, p_request);
  update bubble_private.chat_messages set post_id = pid where id = (msg ->> 'id')::uuid;

  -- Something with a ranking of its own goes on the List even without a rating. The rest joins only when it has one.
  area := bubble_private.list_category(kind);
  if area <> 'other' and length(name) <= 80
      and (select count(*) from bubble_private.list_items i where i.bubble_id = p_bubble) < 300 then
    insert into bubble_private.list_items (bubble_id, category, title, added_by, post_id)
      values (p_bubble, area, name, uid, pid) on conflict do nothing;
  end if;

  output := bubble_private.chat_message_json((msg ->> 'id')::uuid, uid);
  update bubble_private.request_keys set result = output
    where actor = uid and operation = 'share_update' and request_id = p_request;
  return output;
end $$;

-- The photos and videos on a bubble's cards, newest first: what happened between the plans, which have albums of their own.
create function public.list_update_photos(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  return coalesce((select jsonb_agg(x.file order by x.created_at desc, x.id, x.position) from (
    select bubble_private.media_json(m) file, p.created_at, p.id, t.position
      from bubble_private.posts p join bubble_private.activities a on a.post_id = p.id
        join bubble_private.attachments t on t.post_id = p.id join bubble_private.media_objects m on m.id = t.media_id
      where p.bubble_id = p_bubble and a.activity_type <> 'ask' and not bubble_private.is_blocked(auth.uid(), p.author_id)
      order by p.created_at desc, p.id, t.position limit 60) x), '[]'::jsonb);
end $$;

revoke all on function bubble_private.update_json(uuid) from public, anon, authenticated;
revoke all on function public.share_update(uuid, uuid, text, text, text, smallint, uuid[], uuid), public.list_update_photos(uuid) from public, anon;
grant execute on function public.share_update(uuid, uuid, text, text, text, smallint, uuid[], uuid), public.list_update_photos(uuid) to authenticated;
