begin;

-- A sticker and a cover look, picked on the post. The cover names a look the app already knows.
create function bubble_private.flair_ok(p_flair jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p_flair is null or case when jsonb_typeof(p_flair) = 'object' then
    p_flair - 'sticker' - 'cover' = '{}'::jsonb
    and (not jsonb_exists(p_flair, 'sticker') or (jsonb_typeof(p_flair -> 'sticker') = 'string' and length(p_flair ->> 'sticker') between 1 and 16))
    and (not jsonb_exists(p_flair, 'cover') or (jsonb_typeof(p_flair -> 'cover') = 'string' and p_flair ->> 'cover' ~ '^[a-z_]{2,16}$'))
  else false end;
$$;
alter table bubble_private.posts add column flair jsonb;
alter table bubble_private.posts add constraint posts_flair_check check (bubble_private.flair_ok(flair));

-- A poll on a post: two to six choices, and one vote each. Voting again moves the vote.
create table bubble_private.post_poll_options (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references bubble_private.posts (id) on delete cascade,
  position smallint not null,
  text text not null check (length(btrim(text)) between 1 and 60),
  unique (post_id, position),
  unique (id, post_id)
);
create table bubble_private.post_poll_votes (
  post_id uuid not null references bubble_private.posts (id) on delete cascade,
  option_id uuid not null,
  user_id uuid not null references bubble_private.profiles (user_id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (post_id, user_id),
  foreign key (option_id, post_id) references bubble_private.post_poll_options (id, post_id) on delete cascade
);
create index post_poll_votes_option_idx on bubble_private.post_poll_votes (option_id);
create index post_poll_votes_user_idx on bubble_private.post_poll_votes (user_id);
alter table bubble_private.post_poll_options enable row level security;
alter table bubble_private.post_poll_votes enable row level security;
revoke all on bubble_private.post_poll_options, bubble_private.post_poll_votes from public, anon, authenticated;

-- A reply can recommend something: the thing it points at, if it is still there.
alter table bubble_private.replies add column thing_id uuid references bubble_private.things (id) on delete set null;
create index replies_thing_idx on bubble_private.replies (thing_id) where thing_id is not null;

-- As before, with p_flair: {"sticker", "cover"} and p_poll: two to six choices.
drop function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text, jsonb);
create function public.post_to_front(p_bubble uuid, p_headline text, p_body text, p_request uuid, p_media uuid[] default '{}',
  p_list text default null, p_score numeric default null, p_ask boolean default false, p_thing text default null, p_tags jsonb default '[]',
  p_flair jsonb default null, p_poll jsonb default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; pid uuid; tid uuid; head text := btrim(coalesce(p_headline, ''));
  words text := btrim(coalesce(p_body, '')); list text := nullif(btrim(coalesce(p_list, '')), '');
  thing text := coalesce(nullif(btrim(coalesce(p_thing, '')), ''), case when list is not null then head end);
  media uuid[] := coalesce(p_media, '{}'); n integer := cardinality(coalesce(p_media, '{}'));
  tags jsonb := coalesce(p_tags, '[]'); g record;
  flair jsonb := nullif(nullif(p_flair, '{}'::jsonb), 'null'::jsonb); choices jsonb := '[]'; c jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.require_member(p_bubble);
  if length(head) not between 1 and 120 then raise exception 'Use 1–120 characters for the headline.'; end if;
  if length(words) > 2000 then raise exception 'Use up to 2000 characters.'; end if;
  if thing is null and p_score is not null then raise exception 'Say what you’re rating.'; end if;
  if length(list) > 40 then raise exception 'Use up to 40 characters for the list.'; end if;
  if length(thing) > 80 then raise exception 'Use up to 80 characters for its name.'; end if;
  if n > 10 then raise exception 'Use up to 10 photos in a post.'; end if;
  if (select count(distinct x) from unnest(media) x) <> n then raise exception 'Choose each file once.'; end if;
  if jsonb_typeof(tags) <> 'array' or jsonb_array_length(tags) > 20 then raise exception 'Tag up to 20 people.'; end if;
  if not bubble_private.flair_ok(flair) then raise exception 'Check the sticker and cover.'; end if;
  if p_poll is not null and jsonb_typeof(p_poll) <> 'null' and p_poll <> '[]'::jsonb then
    if jsonb_typeof(p_poll) <> 'array' or jsonb_array_length(p_poll) not between 2 and 6 then raise exception 'Give the poll 2–6 choices.'; end if;
    for c in select x from jsonb_array_elements(p_poll) x loop
      if jsonb_typeof(c) <> 'string' or length(btrim(c #>> '{}')) not between 1 and 60 then raise exception 'Use 1–60 characters for each choice.'; end if;
      choices := choices || to_jsonb(btrim(c #>> '{}'));
    end loop;
    if (select count(distinct lower(x)) from jsonb_array_elements_text(choices) x) <> jsonb_array_length(choices) then
      raise exception 'Each choice should be different.'; end if;
  end if;
  select * into claim from bubble_private.claim_request('post_to_front', p_request, jsonb_build_object('bubble', p_bubble,
    'headline', head, 'body', words, 'media', to_jsonb(media), 'list', list, 'score', p_score, 'ask', coalesce(p_ask, false), 'thing', thing, 'tags', tags,
    'flair', flair, 'poll', choices));
  if claim.replay then return (claim.stored #>> '{}')::uuid; end if;
  if (select count(*) from bubble_private.media_objects m where m.id = any(media) and m.owner_id = uid and m.bubble_id = p_bubble
      and m.state = 'ready' and not exists (select from bubble_private.attachments a where a.media_id = m.id)) <> n then
    raise exception 'Choose files that finished uploading.'; end if;
  if thing is not null then
    list := coalesce((select t.list_name from bubble_private.things t where t.bubble_id = p_bubble and lower(t.list_name) = lower(list) limit 1), list, '');
    -- Something already here gets your score instead of a second entry, and its first list if it had none.
    select t.id into tid from bubble_private.things t where t.bubble_id = p_bubble and lower(t.title) = lower(thing)
      and (list = '' or t.list_name = '' or lower(t.list_name) = lower(list)) order by t.list_name = '', t.created_at limit 1 for update;
    if tid is null then
      insert into bubble_private.things (bubble_id, list_name, title, added_by) values (p_bubble, list, thing, uid)
        on conflict (bubble_id, lower(list_name), lower(title)) do update set title = bubble_private.things.title returning id into tid;
    else
      update bubble_private.things set list_name = list where id = tid and list_name = '' and list <> '';
    end if;
    if p_thing is null then
      select title into head from bubble_private.things where id = tid;
      perform bubble_private.save_score(tid, p_score, words);
    else
      perform bubble_private.save_score(tid, p_score, left(btrim(head || E'\n' || words), 2000));
    end if;
  end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body, headline, thing_id, asks, flair)
    values (p_bubble, uid, 'update', words, head, tid, coalesce(p_ask, false), flair) returning id into pid;
  insert into bubble_private.attachments (media_id, post_id, position)
    select t.id, pid, (t.o - 1)::smallint from unnest(media) with ordinality t(id, o);
  insert into bubble_private.post_poll_options (post_id, position, text)
    select pid, (t.o - 1)::smallint, t.text from jsonb_array_elements_text(choices) with ordinality t(text, o);
  -- Only people here, and never yourself. Each of them hears about it once.
  for g in select distinct on (x ->> 'userId') x ->> 'userId' as who, btrim(coalesce(x ->> 'said', '')) as said from jsonb_array_elements(tags) x loop
    if g.who is null or g.who !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or g.who::uuid = uid or length(g.said) not between 1 and 60
        or not bubble_private.is_active_member(p_bubble, g.who::uuid) or bubble_private.is_blocked(uid, g.who::uuid) then
      raise exception 'Check the people you tagged.'; end if;
    insert into bubble_private.post_tags (post_id, user_id, said) values (pid, g.who::uuid, g.said);
    perform bubble_private.notify(g.who::uuid, 'mention', 'mention:' || pid, null, false, p_bubble, uid, pid, null, null, null, null);
  end loop;
  update bubble_private.request_keys set result = to_jsonb(pid) where actor = uid and operation = 'post_to_front' and request_id = p_request;
  return pid;
end $$;

-- Picking a choice, or taking the vote back. One vote each: a new choice replaces the old one.
create function public.vote_in_poll(p_option uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); o bubble_private.post_poll_options; p bubble_private.posts;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  select x.* into o from bubble_private.post_poll_options x where x.id = p_option;
  if o.id is null then raise exception 'Poll not found.'; end if;
  perform bubble_private.post_bubble(o.post_id);
  select x.* into p from bubble_private.posts x where x.id = o.post_id;
  if bubble_private.is_blocked(uid, p.author_id) then raise exception 'Poll not found.'; end if;
  if coalesce(p_on, true) then
    insert into bubble_private.post_poll_votes (post_id, option_id, user_id) values (o.post_id, o.id, uid)
      on conflict (post_id, user_id) do update set option_id = excluded.option_id, created_at = clock_timestamp();
  else
    delete from bubble_private.post_poll_votes where post_id = o.post_id and user_id = uid and option_id = o.id;
  end if;
  perform bubble_private.signal_bubble(p.bubble_id, 'feed');
end $$;

-- A reply that also recommends something, with your score for it. Replies notify as they always do.
create function public.reply_with_rec(p_post uuid, p_body text, p_request uuid, p_thing text, p_list text default null, p_score numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); bid uuid; claim record; output jsonb; rid uuid; tid uuid;
  words text := btrim(coalesce(p_body, '')); thing text := nullif(btrim(coalesce(p_thing, '')), ''); list text := nullif(btrim(coalesce(p_list, '')), '');
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  bid := bubble_private.post_bubble(p_post);
  if length(words) not between 1 and 1000 then raise exception 'Use 1–1000 characters for a reply.'; end if;
  if thing is null and p_score is not null then raise exception 'Say what you’re rating.'; end if;
  if length(list) > 40 then raise exception 'Use up to 40 characters for the list.'; end if;
  if length(thing) > 80 then raise exception 'Use up to 80 characters for its name.'; end if;
  if thing is not null and (p_score is null or p_score not between 1 and 5 or p_score <> trunc(p_score)) then raise exception 'Choose 1 to 5 bubbles.'; end if;
  select * into claim from bubble_private.claim_request('reply_with_rec', p_request,
    jsonb_build_object('post', p_post, 'body', words, 'thing', thing, 'list', list, 'score', p_score));
  if claim.replay then return claim.stored; end if;
  output := public.add_reply(p_post, null, words, p_request);
  if thing is not null then
    rid := (output ->> 'id')::uuid;
    list := coalesce((select t.list_name from bubble_private.things t where t.bubble_id = bid and lower(t.list_name) = lower(list) limit 1), list, '');
    -- Something already here gets your score instead of a second entry, and its first list if it had none.
    select t.id into tid from bubble_private.things t where t.bubble_id = bid and lower(t.title) = lower(thing)
      and (list = '' or t.list_name = '' or lower(t.list_name) = lower(list)) order by t.list_name = '', t.created_at limit 1 for update;
    if tid is null then
      insert into bubble_private.things (bubble_id, list_name, title, added_by) values (bid, list, thing, uid)
        on conflict (bubble_id, lower(list_name), lower(title)) do update set title = bubble_private.things.title returning id into tid;
    else
      update bubble_private.things set list_name = list where id = tid and list_name = '' and list <> '';
    end if;
    perform bubble_private.save_score(tid, p_score, words);
    update bubble_private.replies set thing_id = tid where id = rid;
    output := output || jsonb_build_object('thingId', tid);
  end if;
  update bubble_private.request_keys set result = output where actor = uid and operation = 'reply_with_rec' and request_id = p_request;
  return output;
end $$;

-- As before, with the flair, the poll and what each reply recommends.
do $$
declare src text; fixed text;
begin
  src := pg_get_functiondef('bubble_private.front_post_json(bubble_private.posts, uuid)'::regprocedure);
  fixed := replace(src, E'    ''plan'', case', E'    ''flair'', p.flair,\n'
    || E'    ''poll'', (select jsonb_build_object(''options'', jsonb_agg(jsonb_build_object(''id'', q.id, ''text'', q.text,\n'
    || E'      ''votes'', (select coalesce(jsonb_agg(pv.user_id order by pv.created_at), ''[]''::jsonb) from bubble_private.post_poll_votes pv\n'
    || E'        where pv.option_id = q.id and not bubble_private.is_blocked(p_viewer, pv.user_id))) order by q.position))\n'
    || E'      from bubble_private.post_poll_options q where q.post_id = p.id having count(*) > 0),\n'
    || '    ''plan'', case');
  if fixed = src then raise exception 'front_post_json changed shape'; end if;
  src := fixed;
  fixed := replace(src, '''text'', r.body)', '''text'', r.body,' || E'\n'
    || E'      ''rec'', (select jsonb_build_object(''thingId'', t.id, ''title'', t.title, ''list'', t.list_name, ''n'', s.score)\n'
    || E'        from bubble_private.things t join bubble_private.thing_scores s on s.thing_id = t.id and s.user_id = r.author_id where t.id = r.thing_id))');
  if fixed = src then raise exception 'front_post_json changed shape'; end if;
  execute fixed;
end $$;

revoke all on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text, jsonb, jsonb, jsonb),
  public.vote_in_poll(uuid, boolean), public.reply_with_rec(uuid, text, uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text, jsonb, jsonb, jsonb),
  public.vote_in_poll(uuid, boolean), public.reply_with_rec(uuid, text, uuid, text, text, numeric) to authenticated;
commit;
