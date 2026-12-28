begin;

-- Links inside a post's title. A member who writes "I am reading The Kite Runner at Blue Bottle Coffee" can pick the
-- book and the place from suggestions; each pick is stored here, next to the title, as
--   {kind: 'book', text, url}            the text links to an Open Library page
--   {kind: 'place', text, lat, lng}      the text is shown with a pin and opens the map
-- `text` is the exact words in the title that carry the link.

alter table bubble_private.activities add column links jsonb not null default '[]'::jsonb;
alter table bubble_private.activities add constraint activities_links_check check (jsonb_typeof(links) = 'array');

-- True when every link names words that are really in the title and points somewhere acceptable: books only to
-- Open Library, places only to real coordinates. At most 3 links.
create function bubble_private.valid_title_links(p_title text, p_links jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_links) = 'array' then jsonb_array_length(p_links) <= 3 and not exists (
    select 1 from jsonb_array_elements(p_links) l
    where not (
      jsonb_typeof(l) = 'object'
      and l ->> 'kind' in ('book', 'place')
      and jsonb_typeof(l -> 'text') = 'string'
      and length(l ->> 'text') between 1 and 120
      and strpos(p_title, l ->> 'text') > 0
      and case l ->> 'kind'
        when 'book' then jsonb_typeof(l -> 'url') = 'string' and (l ->> 'url') ~ '^https://openlibrary\.org/(works|books)/OL[0-9]+[WM]$'
        else case when jsonb_typeof(l -> 'lat') = 'number' and jsonb_typeof(l -> 'lng') = 'number'
          then (l ->> 'lat')::numeric between -90 and 90 and (l ->> 'lng')::numeric between -180 and 180
          else false end
      end)) else false end;
$$;

-- Keeps only the known fields, in order, so nothing else can be stored.
create function bubble_private.clean_title_links(p_links jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('kind', l.v ->> 'kind', 'text', l.v ->> 'text',
    'url', l.v ->> 'url', 'lat', l.v -> 'lat', 'lng', l.v -> 'lng')) order by l.n), '[]'::jsonb)
  from jsonb_array_elements(p_links) with ordinality as l(v, n);
$$;

revoke all on function bubble_private.valid_title_links(text, jsonb), bubble_private.clean_title_links(jsonb)
  from public, anon, authenticated;

create or replace function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer),
    'activity', case when a.post_id is not null then
      jsonb_build_object('type', a.activity_type, 'title', a.title, 'verdict', rc.verdict, 'rating', rc.rating,
        'links', a.links) end,
    'plan', case when p.kind = 'plan' then
      (select bubble_private.event_json(o.id, p_viewer, false) from bubble_private.event_occurrences o where o.post_id = p.id) end,
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'path', m.object_key,
        'contentType', m.content_type, 'byteSize', m.byte_size, 'durationMs', m.duration_ms,
        'width', m.width, 'height', m.height) order by t.position)
      from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
      where t.post_id = p.id), '[]'::jsonb))
  from bubble_private.posts p
  join bubble_private.profiles pr on pr.user_id = p.author_id
  left join bubble_private.activities a on a.post_id = p.id
  left join bubble_private.recommendations rc on rc.post_id = p.id
  where p.id = p_post;
$$;

-- p_links is new. Everything else is as before.
drop function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid);
create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid,
  p_activity_type text default null, p_title text default null, p_rating smallint default null,
  p_media uuid[] default '{}', p_crosspost uuid default null, p_links jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; pid uuid; output jsonb; new_body text := btrim(coalesce(p_body, '')); new_title text := btrim(coalesce(p_title, ''));
  media uuid[] := coalesce(p_media, '{}'); media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
  links jsonb := coalesce(p_links, '[]'::jsonb);
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_kind not in ('update', 'major_update', 'activity') then raise exception 'Choose a post type.'; end if;
  if media_count > 4 then raise exception 'Use up to 4 files in a post.'; end if;
  if (select count(distinct x) from unnest(media) x) <> media_count then raise exception 'Choose each file once.'; end if;
  if p_kind = 'activity' then
    if p_activity_type is null or not bubble_private.is_activity_type(p_activity_type) then
      raise exception 'Choose an activity.'; end if;
    if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for what you did.'; end if;
    if length(new_body) > 2000 then raise exception 'Use up to 2000 characters for a comment.'; end if;
    if p_rating is not null and p_rating not between 1 and 5 then
      raise exception 'Choose 1 to 5 stars.'; end if;
    if p_rating is not null and p_activity_type = 'ask' then
      raise exception 'A question cannot carry a recommendation.'; end if;
    if not bubble_private.valid_title_links(new_title, links) then
      raise exception 'Check the links in the title.'; end if;
    links := bubble_private.clean_title_links(links);
  else
    if p_activity_type is not null or p_title is not null or p_rating is not null or links <> '[]'::jsonb then
      raise exception 'Choose a post type.'; end if;
    if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
      raise exception 'Use 1–2000 characters for a post.'; end if;
  end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', new_body,
      'type', p_activity_type, 'title', nullif(new_title, ''), 'rating', p_rating, 'media', to_jsonb(media),
      'crosspost', p_crosspost, 'links', links));
  if claim.replay then return claim.stored; end if;
  if p_crosspost is not null and exists (select from bubble_private.posts p
      where p.crosspost_id = p_crosspost and (p.author_id <> auth.uid() or p.bubble_id = p_bubble)) then
    raise exception 'Choose a post to share.'; end if;
  if (select count(*) from bubble_private.media_objects m
        where m.id = any(media) and m.owner_id = auth.uid() and m.bubble_id = p_bubble and m.state = 'ready'
          and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> media_count then
    raise exception 'Choose files that finished uploading.'; end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body, crosspost_id)
    values (p_bubble, auth.uid(), p_kind, new_body, p_crosspost) returning id into pid;
  insert into bubble_private.attachments (media_id, post_id, position)
    select t.id, pid, (t.n - 1)::smallint from unnest(media) with ordinality as t(id, n);
  if p_kind = 'activity' then
    insert into bubble_private.activities (post_id, activity_type, title, links)
      values (pid, p_activity_type, new_title, links);
    if p_rating is not null then
      insert into bubble_private.recommendations (post_id, rating) values (pid, p_rating);
    end if;
  end if;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

revoke all on function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid, jsonb)
  to authenticated;
commit;
