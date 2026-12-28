begin;

-- Two additions to a post's title.
--
--   * A label: one emoji that says what the post is about (📖 for reading, 🧑‍🍳 for cooking, ❓ for a question). The app
--     picks it from the words and the author can change or remove it. Stored in activities.emoji.
--   * Tags: "@Suhana finished a 10k on Sunday". A tag is a title link of kind 'member', {kind, text, userId}, where
--     `text` is the "@Name" in the title. The post stays the author's; the tagged person gets a 'mention'
--     notification. Tagged people must be current members of the bubble the post goes to and not blocked either way.
--     Up to 5 links of any kind per title.

-- Notifications ---------------------------------------------------------------------------------------------

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check
  check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'mention'));

create or replace function bubble_private.notification_visible(n bubble_private.notifications) returns boolean
language sql stable security definer set search_path = '' as $$
  select case n.kind
    when 'invitation' then exists (select from bubble_private.invitations i
      join bubble_private.bubbles b on b.id = i.bubble_id and b.status = 'active'
      join auth.users u on u.id = n.user_id
      where i.id = n.invitation_id and i.status = 'pending' and i.expires_at > now()
        and i.email = lower(btrim(u.email)) and u.email_confirmed_at is not null)
    when 'reply' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
      and bubble_private.is_active_member(n.bubble_id, n.user_id)
    when 'mention' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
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
    when 'event_updated' then exists (select from bubble_private.bubbles b where b.id = n.bubble_id and b.status = 'active')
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
    else false
  end;
$$;

-- Same as before, with push text for the new kind.
create or replace function public.claim_push_jobs(p_limit integer default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
        when 'reply' then 'Someone replied to you.'
        when 'mention' then 'Someone mentioned you in a post.'
        when 'reaction' then 'Someone reacted to you.'
        when 'member_joined' then 'Someone new joined your bubble.'
        when 'event_created' then 'A new plan was made.'
        when 'event_updated' then case n.detail
          when 'poll' then 'Voting is open again on a plan.'
          else 'A plan was updated.' end
        else case n.detail
          when '1h' then 'A plan starts within the hour.'
          when '24h' then 'A plan is coming up tomorrow.'
          else 'A plan is coming up soon.' end
      end,
      'data', jsonb_build_object('kind', n.kind, 'notificationId', n.id));
  end loop;
  return result;
end $$;

-- Labels and links ---------------------------------------------------------------------------------------------

alter table bubble_private.activities add column emoji text;

-- One or a few emoji (a chef's hat is three characters joined together), and nothing else: no letters, digits or markup.
create function bubble_private.valid_post_emoji(p_emoji text) returns boolean
language sql immutable set search_path = '' as $$
  select p_emoji is null or (length(p_emoji) between 1 and 12
    and p_emoji ~ '^[\U0001F000-\U0001FAFF\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\u200D\uFE0F]+$');
$$;
alter table bubble_private.activities add constraint activities_emoji_check check (bubble_private.valid_post_emoji(emoji));

-- Books only to Open Library, places only to real coordinates, people by id and "@Name". At most 5 links in all.
create or replace function bubble_private.valid_title_links(p_title text, p_links jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_links) = 'array' then jsonb_array_length(p_links) <= 5 and not exists (
    select 1 from jsonb_array_elements(p_links) l
    where not (
      jsonb_typeof(l) = 'object'
      and l ->> 'kind' in ('book', 'place', 'member')
      and jsonb_typeof(l -> 'text') = 'string'
      and length(l ->> 'text') between 1 and 120
      and strpos(p_title, l ->> 'text') > 0
      and case l ->> 'kind'
        when 'book' then jsonb_typeof(l -> 'url') = 'string' and (l ->> 'url') ~ '^https://openlibrary\.org/(works|books)/OL[0-9]+[WM]$'
        when 'member' then jsonb_typeof(l -> 'userId') = 'string'
          and (l ->> 'userId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and (l ->> 'text') ~ '^@.'
        else case when jsonb_typeof(l -> 'lat') = 'number' and jsonb_typeof(l -> 'lng') = 'number'
          then (l ->> 'lat')::numeric between -90 and 90 and (l ->> 'lng')::numeric between -180 and 180
          else false end
      end)) else false end;
$$;

create or replace function bubble_private.clean_title_links(p_links jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('kind', l.v ->> 'kind', 'text', l.v ->> 'text',
    'url', l.v ->> 'url', 'lat', l.v -> 'lat', 'lng', l.v -> 'lng', 'userId', l.v ->> 'userId')) order by l.n), '[]'::jsonb)
  from jsonb_array_elements(p_links) with ordinality as l(v, n);
$$;

revoke all on function bubble_private.valid_post_emoji(text) from public, anon, authenticated;

create or replace function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer),
    'activity', case when a.post_id is not null then
      jsonb_build_object('type', a.activity_type, 'title', a.title, 'verdict', rc.verdict, 'rating', rc.rating,
        'links', a.links, 'emoji', a.emoji) end,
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

-- p_emoji is new; tagged people are checked and told. Everything else is as before.
drop function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid, jsonb);
create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid,
  p_activity_type text default null, p_title text default null, p_rating smallint default null,
  p_media uuid[] default '{}', p_crosspost uuid default null, p_links jsonb default '[]'::jsonb,
  p_emoji text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; pid uuid; output jsonb; new_body text := btrim(coalesce(p_body, '')); new_title text := btrim(coalesce(p_title, ''));
  media uuid[] := coalesce(p_media, '{}'); media_count integer := coalesce(array_length(coalesce(p_media, '{}'), 1), 0);
  links jsonb := coalesce(p_links, '[]'::jsonb); new_emoji text := nullif(btrim(coalesce(p_emoji, '')), ''); target uuid;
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
    if not bubble_private.valid_post_emoji(new_emoji) then
      raise exception 'Choose one emoji for the label.'; end if;
    links := bubble_private.clean_title_links(links);
  else
    if p_activity_type is not null or p_title is not null or p_rating is not null or links <> '[]'::jsonb or new_emoji is not null then
      raise exception 'Choose a post type.'; end if;
    if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
      raise exception 'Use 1–2000 characters for a post.'; end if;
  end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', new_body,
      'type', p_activity_type, 'title', nullif(new_title, ''), 'rating', p_rating, 'media', to_jsonb(media),
      'crosspost', p_crosspost, 'links', links, 'emoji', new_emoji));
  if claim.replay then return claim.stored; end if;
  if exists (select from jsonb_array_elements(links) l where l ->> 'kind' = 'member' and not (
      (l ->> 'userId')::uuid <> auth.uid()
      and bubble_private.is_active_member(p_bubble, (l ->> 'userId')::uuid)
      and not bubble_private.is_blocked(auth.uid(), (l ->> 'userId')::uuid))) then
    raise exception 'Check the people you tagged.'; end if;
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
    insert into bubble_private.activities (post_id, activity_type, title, links, emoji)
      values (pid, p_activity_type, new_title, links, new_emoji);
    if p_rating is not null then
      insert into bubble_private.recommendations (post_id, rating) values (pid, p_rating);
    end if;
    for target in select distinct (l ->> 'userId')::uuid from jsonb_array_elements(links) l where l ->> 'kind' = 'member' loop
      perform bubble_private.notify(target, 'mention', 'mention:' || pid || ':' || target, null, false, p_bubble, auth.uid(),
        pid, null, null, null, null);
    end loop;
  end if;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

revoke all on function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.create_post(uuid, text, text, uuid, text, text, smallint, uuid[], uuid, jsonb, text)
  to authenticated;
commit;
