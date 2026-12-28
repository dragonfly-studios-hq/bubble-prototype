begin;

-- Titles and star ratings.
--  * A post written in the new composer has a title that is the whole sentence ("I read The Kite Runner",
--    "Which dress looks better?"), so it takes one of two new activity types: 'did' (something the member did)
--    and 'ask' (a question or request for advice). Older types still read "I ate" + title.
--  * A recommendation is 1–5 stars. The three-way verdict the app used before is now derived from the stars
--    (4–5 highly recommend, 3 mixed, 1–2 would skip), so it can never disagree with them.

create function bubble_private.is_activity_type(p_type text) returns boolean
language sql immutable set search_path = '' as $$
  select p_type in ('ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran',
    'live_music', 'did', 'ask');
$$;
revoke all on function bubble_private.is_activity_type(text) from public, anon, authenticated;

alter table bubble_private.activities drop constraint activities_activity_type_check;
alter table bubble_private.activities add constraint activities_activity_type_check
  check (bubble_private.is_activity_type(activity_type));

alter table bubble_private.recommendations add column rating smallint;
update bubble_private.recommendations set rating = case verdict when 'highly_recommend' then 5 when 'mixed' then 3 else 1 end;
alter table bubble_private.recommendations alter column rating set not null;
alter table bubble_private.recommendations add constraint recommendations_rating_check check (rating between 1 and 5);
alter table bubble_private.recommendations drop column verdict;
alter table bubble_private.recommendations add column verdict text generated always as (
  case when rating >= 4 then 'highly_recommend' when rating = 3 then 'mixed' else 'would_skip' end) stored not null;

create or replace function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer),
    'activity', case when a.post_id is not null then
      jsonb_build_object('type', a.activity_type, 'title', a.title, 'verdict', rc.verdict, 'rating', rc.rating) end,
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

-- p_rating replaces p_verdict. Leaving it null means "just sharing" and keeps the post out of recommendation history.
drop function public.create_post(uuid, text, text, uuid, text, text, text, uuid[], uuid);
create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid,
  p_activity_type text default null, p_title text default null, p_rating smallint default null,
  p_media uuid[] default '{}', p_crosspost uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; pid uuid; output jsonb; new_body text := btrim(coalesce(p_body, '')); new_title text := btrim(coalesce(p_title, ''));
  media uuid[] := coalesce(p_media, '{}'); media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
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
  else
    if p_activity_type is not null or p_title is not null or p_rating is not null then
      raise exception 'Choose a post type.'; end if;
    if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
      raise exception 'Use 1–2000 characters for a post.'; end if;
  end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', new_body,
      'type', p_activity_type, 'title', nullif(new_title, ''), 'rating', p_rating, 'media', to_jsonb(media),
      'crosspost', p_crosspost));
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
    insert into bubble_private.activities (post_id, activity_type, title) values (pid, p_activity_type, new_title);
    if p_rating is not null then
      insert into bubble_private.recommendations (post_id, rating) values (pid, p_rating);
    end if;
  end if;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

-- Adds, changes or (with a null rating) clears the recommendation on the author's activity post.
drop function public.set_verdict(uuid, text, integer);
create function public.set_rating(p_post uuid, p_rating smallint, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare post record; kind text;
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  if p_rating is not null and p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars.'; end if;
  select * into post from bubble_private.posts where id = p_post for update;
  if post.kind <> 'activity' then raise exception 'Choose an activity post.'; end if;
  if post.author_id <> auth.uid() then raise exception 'Only the author can change a recommendation.'; end if;
  if post.version <> p_version then raise exception 'This post was changed by someone else. Reload and try again.'; end if;
  select a.activity_type into kind from bubble_private.activities a where a.post_id = p_post;
  if p_rating is not null and kind = 'ask' then raise exception 'A question cannot carry a recommendation.'; end if;
  if p_rating is null then
    delete from bubble_private.recommendations where post_id = p_post;
  else
    insert into bubble_private.recommendations (post_id, rating) values (p_post, p_rating)
      on conflict (post_id) do update set rating = excluded.rating, updated_at = clock_timestamp();
  end if;
  update bubble_private.posts set version = version + 1 where id = p_post;
  return bubble_private.post_json(p_post, auth.uid());
end $$;

create or replace function public.list_recommendations(p_bubble uuid, p_type text default null, p_before_at timestamptz default null,
  p_before_id uuid default null, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); rows jsonb; more boolean; last_at timestamptz; last_id uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Choose a complete cursor.'; end if;
  if p_type is not null and not bubble_private.is_activity_type(p_type) then
    raise exception 'Choose an activity.'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) into rows
    from (select p.id, p.created_at, a.activity_type, a.title, rc.verdict, rc.rating, p.author_id, pr.display_name
          from bubble_private.recommendations rc
          join bubble_private.activities a on a.post_id = rc.post_id
          join bubble_private.posts p on p.id = rc.post_id
          join bubble_private.profiles pr on pr.user_id = p.author_id
          where p.bubble_id = p_bubble and (p_type is null or a.activity_type = p_type)
            and (p_before_at is null or (p.created_at, p.id) < (p_before_at, p_before_id))
          order by p.created_at desc, p.id desc limit lim + 1) x;
  more := jsonb_array_length(rows) > lim;
  if more then
    last_at := (rows -> (lim - 1) ->> 'created_at')::timestamptz;
    last_id := (rows -> (lim - 1) ->> 'id')::uuid;
  end if;
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(jsonb_build_object('postId', e ->> 'id', 'activityType', e ->> 'activity_type',
        'title', e ->> 'title', 'verdict', e ->> 'verdict', 'rating', (e ->> 'rating')::integer, 'authorId', e ->> 'author_id',
        'authorName', e ->> 'display_name', 'createdAt', e ->> 'created_at') order by o), '[]'::jsonb)
      from jsonb_array_elements(rows) with ordinality t(e, o) where o <= lim),
    'nextCursor', case when more then jsonb_build_object('createdAt', last_at, 'id', last_id) end);
end $$;

revoke all on function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid),
  public.set_rating(uuid, smallint, integer) from public, anon, authenticated;
grant execute on function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid),
  public.set_rating(uuid, smallint, integer) to authenticated;
commit;
