begin;

-- Posting to several bubbles at once. Each bubble still gets its own post (its own replies, reactions, files and
-- lifetime); the app sends the same p_crosspost with every copy so the Catch up feed can show them as one card.
-- The feed only merges copies by the same author, so a made-up id can never pull anyone else's posts into a card.
-- Nothing else changes: p_crosspost is null for an ordinary post, and a retry with the same request id still
-- returns the original post.

drop function public.create_post(uuid, text, text, uuid, text, text, text, uuid[]);

-- One copy per bubble; a second copy of the same crosspost in a bubble is a bug, not a repost.
create unique index posts_crosspost_bubble_key on bubble_private.posts (crosspost_id, bubble_id) where crosspost_id is not null;

create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid,
  p_activity_type text default null, p_title text default null, p_verdict text default null,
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
    if length(new_body) > 2000 or (length(new_body) = 0 and media_count = 0) then
      raise exception 'Use 1–2000 characters for a post.'; end if;
  end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', new_body,
      'type', p_activity_type, 'title', nullif(new_title, ''), 'verdict', p_verdict, 'media', to_jsonb(media),
      'crosspost', p_crosspost));
  if claim.replay then return claim.stored; end if;
  if p_crosspost is not null and exists (select from bubble_private.posts p
      where p.crosspost_id = p_crosspost and (p.author_id <> auth.uid() or p.bubble_id = p_bubble)) then
    raise exception 'Choose a post to share.'; end if;
  -- The files must be this member's ready uploads for this bubble; attachments' primary key stops two posts
  -- (even concurrent ones) from claiming the same upload.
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
    if p_verdict is not null then
      insert into bubble_private.recommendations (post_id, verdict) values (pid, p_verdict);
    end if;
  end if;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

revoke all on function public.create_post(uuid, text, text, uuid, text, text, text, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.create_post(uuid, text, text, uuid, text, text, text, uuid[], uuid) to authenticated;
commit;
