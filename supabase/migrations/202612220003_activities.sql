begin;

-- Activity posts ("I ate …") and the optional recommendation (verdict) a member attaches to one.
-- History is derived by query from these two tables, so deleting a post removes its entry and each bubble
-- only ever sees its own.
alter table bubble_private.posts drop constraint posts_kind_check;
alter table bubble_private.posts add constraint posts_kind_check check (kind in ('update', 'major_update', 'activity'));
-- An activity's commentary is optional; every other kind still needs text.
alter table bubble_private.posts drop constraint posts_body_check;
alter table bubble_private.posts add constraint posts_body_check check (
  length(btrim(body)) <= 2000 and (kind = 'activity' or length(btrim(body)) >= 1));

create table bubble_private.activities (
  post_id uuid primary key references bubble_private.posts on delete cascade,
  activity_type text not null check (activity_type in (
    'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music')),
  title text not null check (length(btrim(title)) between 1 and 120)
);

create table bubble_private.recommendations (
  post_id uuid primary key references bubble_private.activities on delete cascade,
  verdict text not null check (verdict in ('highly_recommend', 'mixed', 'would_skip')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

alter table bubble_private.activities enable row level security;
alter table bubble_private.recommendations enable row level security;
revoke all on bubble_private.activities, bubble_private.recommendations from public, anon, authenticated;

create or replace function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer),
    'activity', case when a.post_id is not null then
      jsonb_build_object('type', a.activity_type, 'title', a.title, 'verdict', rc.verdict) end)
  from bubble_private.posts p
  join bubble_private.profiles pr on pr.user_id = p.author_id
  left join bubble_private.activities a on a.post_id = p.id
  left join bubble_private.recommendations rc on rc.post_id = p.id
  where p.id = p_post;
$$;

-- p_activity_type / p_title / p_verdict only apply to kind 'activity'. A verdict is never implied: leaving it
-- null means "just sharing" and keeps the post out of recommendation history.
drop function public.create_post(uuid, text, text, uuid);
create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid,
  p_activity_type text default null, p_title text default null, p_verdict text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; pid uuid; output jsonb; new_body text := btrim(coalesce(p_body, '')); new_title text := btrim(coalesce(p_title, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_kind not in ('update', 'major_update', 'activity') then raise exception 'Choose a post type.'; end if;
  if p_kind = 'activity' then
    if p_activity_type is null or p_activity_type not in (
      'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music') then
      raise exception 'Choose an activity.'; end if;
    if length(new_title) not between 1 and 120 then raise exception 'Use 1–120 characters for what you did.'; end if;
    if length(new_body) > 2000 then raise exception 'Use up to 2000 characters for a comment.'; end if;
    if p_verdict is not null and p_verdict not in ('highly_recommend', 'mixed', 'would_skip') then
      raise exception 'Choose a verdict.'; end if;
  else
    if p_activity_type is not null or p_title is not null or p_verdict is not null then
      raise exception 'Choose a post type.'; end if;
    if length(new_body) not between 1 and 2000 then raise exception 'Use 1–2000 characters for a post.'; end if;
  end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', new_body,
      'type', p_activity_type, 'title', nullif(new_title, ''), 'verdict', p_verdict));
  if claim.replay then return claim.stored; end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body)
    values (p_bubble, auth.uid(), p_kind, new_body) returning id into pid;
  if p_kind = 'activity' then
    insert into bubble_private.activities (post_id, activity_type, title) values (pid, p_activity_type, new_title);
    if p_verdict is not null then
      insert into bubble_private.recommendations (post_id, verdict) values (pid, p_verdict);
    end if;
  end if;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

-- An activity's commentary may be emptied; the title and type stay fixed.
create or replace function public.edit_post(p_post uuid, p_body text, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare post record; new_body text := btrim(coalesce(p_body, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  select * into post from bubble_private.posts where id = p_post for update;
  if post.kind = 'activity' then
    if length(new_body) > 2000 then raise exception 'Use up to 2000 characters for a comment.'; end if;
  elsif length(new_body) not between 1 and 2000 then
    raise exception 'Use 1–2000 characters for a post.';
  end if;
  if post.author_id <> auth.uid() then raise exception 'Only the author can edit a post.'; end if;
  if post.version <> p_version then raise exception 'This post was changed by someone else. Reload and try again.'; end if;
  update bubble_private.posts set body = new_body, version = version + 1, edited_at = now() where id = p_post;
  return bubble_private.post_json(p_post, auth.uid());
end $$;

-- Adds, changes or (with a null verdict) clears the recommendation on the author's activity post. The entry
-- keeps one row per post, so history never duplicates. p_version is the post version the caller loaded.
create function public.set_verdict(p_post uuid, p_verdict text, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare post record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  if p_verdict is not null and p_verdict not in ('highly_recommend', 'mixed', 'would_skip') then
    raise exception 'Choose a verdict.'; end if;
  select * into post from bubble_private.posts where id = p_post for update;
  if post.kind <> 'activity' then raise exception 'Choose an activity post.'; end if;
  if post.author_id <> auth.uid() then raise exception 'Only the author can change a recommendation.'; end if;
  if post.version <> p_version then raise exception 'This post was changed by someone else. Reload and try again.'; end if;
  if p_verdict is null then
    delete from bubble_private.recommendations where post_id = p_post;
  else
    insert into bubble_private.recommendations (post_id, verdict) values (p_post, p_verdict)
      on conflict (post_id) do update set verdict = excluded.verdict, updated_at = clock_timestamp();
  end if;
  update bubble_private.posts set version = version + 1 where id = p_post;
  return bubble_private.post_json(p_post, auth.uid());
end $$;

-- Recommendation history for one bubble, newest first, optionally for one activity type. Same cursor shape as
-- list_feed; each entry carries the post id so the app can open the original thread.
create function public.list_recommendations(p_bubble uuid, p_type text default null, p_before_at timestamptz default null,
  p_before_id uuid default null, p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); rows jsonb; more boolean; last_at timestamptz; last_id uuid;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Choose a complete cursor.'; end if;
  if p_type is not null and p_type not in (
    'ate', 'watched', 'read', 'went', 'made', 'bought', 'played', 'listened', 'tried', 'hiked', 'ran', 'live_music') then
    raise exception 'Choose an activity.'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb) into rows
    from (select p.id, p.created_at, a.activity_type, a.title, rc.verdict, p.author_id, pr.display_name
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
        'title', e ->> 'title', 'verdict', e ->> 'verdict', 'authorId', e ->> 'author_id',
        'authorName', e ->> 'display_name', 'createdAt', e ->> 'created_at') order by o), '[]'::jsonb)
      from jsonb_array_elements(rows) with ordinality t(e, o) where o <= lim),
    'nextCursor', case when more then jsonb_build_object('createdAt', last_at, 'id', last_id) end);
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.create_post(uuid, text, text, uuid, text, text, text), public.edit_post(uuid, text, integer),
  public.set_verdict(uuid, text, integer), public.list_recommendations(uuid, text, timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function
  public.create_post(uuid, text, text, uuid, text, text, text), public.edit_post(uuid, text, integer),
  public.set_verdict(uuid, text, integer), public.list_recommendations(uuid, text, timestamptz, uuid, integer)
  to authenticated;
commit;
