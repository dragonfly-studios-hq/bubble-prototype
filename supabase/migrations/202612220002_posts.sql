begin;

-- Posts, threaded replies and reactions. Activities, events and shared bios extend posts in later migrations.
create table bubble_private.posts (
  id uuid primary key default gen_random_uuid(),
  bubble_id uuid not null references bubble_private.bubbles on delete cascade,
  author_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  kind text not null default 'update' check (kind in ('update', 'major_update')),
  body text not null check (length(btrim(body)) between 1 and 2000),
  version integer not null default 1,
  created_at timestamptz not null default clock_timestamp(),
  edited_at timestamptz
);
create index on bubble_private.posts (bubble_id, created_at desc, id desc);

-- A reply answers a post or a top-level reply, so threads are at most two levels deep.
create table bubble_private.replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references bubble_private.posts on delete cascade,
  parent_id uuid references bubble_private.replies on delete cascade,
  author_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default clock_timestamp()
);
create index on bubble_private.replies (post_id, created_at, id);

create table bubble_private.reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references bubble_private.posts on delete cascade,
  reply_id uuid references bubble_private.replies on delete cascade,
  user_id uuid not null references bubble_private.profiles(user_id) on delete cascade,
  reaction text not null check (reaction in ('like', 'love', 'laugh', 'wow', 'sad', 'celebrate')),
  created_at timestamptz not null default now(),
  check ((post_id is null) <> (reply_id is null))
);
create unique index on bubble_private.reactions (post_id, user_id, reaction) where post_id is not null;
create unique index on bubble_private.reactions (reply_id, user_id, reaction) where reply_id is not null;

alter table bubble_private.posts enable row level security;
alter table bubble_private.replies enable row level security;
alter table bubble_private.reactions enable row level security;
revoke all on bubble_private.posts, bubble_private.replies, bubble_private.reactions from public, anon, authenticated;

-- Helpers (not exposed) ---------------------------------------------------------------------------

-- Reading and writing content only needs current membership of an active bubble; no bubble lock.
create function bubble_private.require_member(p_bubble uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
                 where m.bubble_id = p_bubble and m.user_id = auth.uid() and m.status = 'active' and b.status = 'active') then
    raise exception 'Bubble not found.';
  end if;
end $$;

-- A post is visible only to current members, so a removed member's saved link finds nothing.
create function bubble_private.post_bubble(p_post uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare bid uuid;
begin
  select p.bubble_id into bid from bubble_private.posts p
    where p.id = p_post and exists (select from bubble_private.members m join bubble_private.bubbles b on b.id = m.bubble_id
      where m.bubble_id = p.bubble_id and m.user_id = auth.uid() and m.status = 'active' and b.status = 'active');
  if bid is null then raise exception 'Post not found.'; end if;
  return bid;
end $$;

create function bubble_private.reactions_json(p_post uuid, p_reply uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('reaction', t.reaction, 'count', t.n, 'mine', t.mine) order by t.reaction), '[]'::jsonb)
  from (select r.reaction, count(*)::integer as n, bool_or(r.user_id = p_viewer) as mine
        from bubble_private.reactions r
        where (p_post is not null and r.post_id = p_post) or (p_reply is not null and r.reply_id = p_reply)
        group by r.reaction) t;
$$;

create function bubble_private.post_json(p_post uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'bubbleId', p.bubble_id, 'kind', p.kind, 'body', p.body, 'version', p.version,
    'authorId', p.author_id, 'authorName', pr.display_name, 'createdAt', p.created_at, 'editedAt', p.edited_at,
    'replyCount', (select count(*)::integer from bubble_private.replies r where r.post_id = p.id),
    'reactions', bubble_private.reactions_json(p.id, null, p_viewer))
  from bubble_private.posts p join bubble_private.profiles pr on pr.user_id = p.author_id where p.id = p_post;
$$;

create function bubble_private.reply_json(p_reply uuid, p_viewer uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'postId', r.post_id, 'parentId', r.parent_id, 'body', r.body,
    'authorId', r.author_id, 'authorName', pr.display_name, 'createdAt', r.created_at,
    'reactions', bubble_private.reactions_json(null, r.id, p_viewer))
  from bubble_private.replies r join bubble_private.profiles pr on pr.user_id = r.author_id where r.id = p_reply;
$$;

-- RPCs --------------------------------------------------------------------------------------------

-- Newest first, paged by the (created_at, id) of the last item seen. nextCursor is null on the last page.
create function public.list_feed(p_bubble uuid, p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  ids uuid[]; more boolean; last_at timestamptz; items jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_member(p_bubble);
  if (p_before_at is null) <> (p_before_id is null) then raise exception 'Choose a complete cursor.'; end if;
  select coalesce(array_agg(x.id order by x.created_at desc, x.id desc), '{}') into ids
    from (select p.id, p.created_at from bubble_private.posts p
          where p.bubble_id = p_bubble and (p_before_at is null or (p.created_at, p.id) < (p_before_at, p_before_id))
          order by p.created_at desc, p.id desc limit lim + 1) x;
  more := coalesce(array_length(ids, 1), 0) > lim;
  ids := ids[1:lim];
  select coalesce(jsonb_agg(bubble_private.post_json(t.id, uid) order by t.o), '[]'::jsonb) into items
    from unnest(ids) with ordinality t(id, o);
  if more then
    select p.created_at into last_at from bubble_private.posts p where p.id = ids[lim];
  end if;
  return jsonb_build_object('items', items,
    'nextCursor', case when more then jsonb_build_object('createdAt', last_at, 'id', ids[lim]) end);
end $$;

create function public.create_post(p_bubble uuid, p_kind text, p_body text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; pid uuid; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_kind not in ('update', 'major_update') then raise exception 'Choose a post type.'; end if;
  if coalesce(length(btrim(p_body)), 0) not between 1 and 2000 then raise exception 'Use 1–2000 characters for a post.'; end if;
  perform bubble_private.require_member(p_bubble);
  select * into claim from bubble_private.claim_request('create_post', p_request,
    jsonb_build_object('bubble', p_bubble, 'kind', p_kind, 'body', btrim(p_body)));
  if claim.replay then return claim.stored; end if;
  insert into bubble_private.posts (bubble_id, author_id, kind, body)
    values (p_bubble, auth.uid(), p_kind, btrim(p_body)) returning id into pid;
  output := bubble_private.post_json(pid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'create_post' and request_id = p_request;
  return output;
end $$;

create function public.get_post(p_post uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  return jsonb_build_object('post', bubble_private.post_json(p_post, uid),
    'replies', coalesce((select jsonb_agg(bubble_private.reply_json(r.id, uid) order by r.created_at, r.id)
      from bubble_private.replies r where r.post_id = p_post), '[]'::jsonb));
end $$;

-- Only the author edits. The caller passes the version it loaded, so a stale edit is rejected, not overwritten.
create function public.edit_post(p_post uuid, p_body text, p_version integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare post record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  if coalesce(length(btrim(p_body)), 0) not between 1 and 2000 then raise exception 'Use 1–2000 characters for a post.'; end if;
  select * into post from bubble_private.posts where id = p_post for update;
  if post.author_id <> auth.uid() then raise exception 'Only the author can edit a post.'; end if;
  if post.version <> p_version then raise exception 'This post was changed by someone else. Reload and try again.'; end if;
  update bubble_private.posts set body = btrim(p_body), version = version + 1, edited_at = now() where id = p_post;
  return bubble_private.post_json(p_post, auth.uid());
end $$;

create function public.delete_post(p_post uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare post record;
begin
  perform bubble_private.verified_email();
  perform bubble_private.post_bubble(p_post);
  select * into post from bubble_private.posts where id = p_post;
  if post.author_id <> auth.uid() and not bubble_private.is_admin(post.bubble_id, auth.uid()) then
    raise exception 'Only the author or a bubble admin can delete a post.'; end if;
  delete from bubble_private.posts where id = p_post;
end $$;

create function public.add_reply(p_post uuid, p_parent uuid, p_body text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare claim record; rid uuid; output jsonb;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  perform bubble_private.post_bubble(p_post);
  if coalesce(length(btrim(p_body)), 0) not between 1 and 1000 then raise exception 'Use 1–1000 characters for a reply.'; end if;
  if p_parent is not null and not exists (select from bubble_private.replies
      where id = p_parent and post_id = p_post and parent_id is null) then
    raise exception 'Reply not found.'; end if;
  select * into claim from bubble_private.claim_request('add_reply', p_request,
    jsonb_build_object('post', p_post, 'parent', p_parent, 'body', btrim(p_body)));
  if claim.replay then return claim.stored; end if;
  insert into bubble_private.replies (post_id, parent_id, author_id, body)
    values (p_post, p_parent, auth.uid(), btrim(p_body)) returning id into rid;
  output := bubble_private.reply_json(rid, auth.uid());
  update bubble_private.request_keys set result = output
    where actor = auth.uid() and operation = 'add_reply' and request_id = p_request;
  return output;
end $$;

create function public.delete_reply(p_reply uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare reply record; bid uuid;
begin
  perform bubble_private.verified_email();
  select * into reply from bubble_private.replies where id = p_reply;
  if not found then raise exception 'Reply not found.'; end if;
  bid := bubble_private.post_bubble(reply.post_id);
  if reply.author_id <> auth.uid() and not bubble_private.is_admin(bid, auth.uid()) then
    raise exception 'Only the author or a bubble admin can delete a reply.'; end if;
  delete from bubble_private.replies where id = p_reply;
end $$;

-- Sets one reaction on a post or a reply, and is safe to repeat. Returns the target's updated reactions.
create function public.set_reaction(p_post uuid, p_reply uuid, p_reaction text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare target_post uuid := p_post;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if (p_post is null) = (p_reply is null) then raise exception 'Choose a post or a reply.'; end if;
  if p_reaction not in ('like', 'love', 'laugh', 'wow', 'sad', 'celebrate') then raise exception 'Choose a reaction.'; end if;
  if p_reply is not null then
    select post_id into target_post from bubble_private.replies where id = p_reply;
    if target_post is null then raise exception 'Reply not found.'; end if;
  end if;
  perform bubble_private.post_bubble(target_post);
  if p_on then
    if p_post is not null then
      insert into bubble_private.reactions (post_id, user_id, reaction) values (p_post, auth.uid(), p_reaction)
        on conflict (post_id, user_id, reaction) where post_id is not null do nothing;
    else
      insert into bubble_private.reactions (reply_id, user_id, reaction) values (p_reply, auth.uid(), p_reaction)
        on conflict (reply_id, user_id, reaction) where reply_id is not null do nothing;
    end if;
  else
    delete from bubble_private.reactions
      where user_id = auth.uid() and reaction = p_reaction and post_id is not distinct from p_post and reply_id is not distinct from p_reply;
  end if;
  return bubble_private.reactions_json(p_post, p_reply, auth.uid());
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function
  public.list_feed(uuid, timestamptz, uuid, integer), public.create_post(uuid, text, text, uuid), public.get_post(uuid),
  public.edit_post(uuid, text, integer), public.delete_post(uuid), public.add_reply(uuid, uuid, text, uuid),
  public.delete_reply(uuid), public.set_reaction(uuid, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function
  public.list_feed(uuid, timestamptz, uuid, integer), public.create_post(uuid, text, text, uuid), public.get_post(uuid),
  public.edit_post(uuid, text, integer), public.delete_post(uuid), public.add_reply(uuid, uuid, text, uuid),
  public.delete_reply(uuid), public.set_reaction(uuid, uuid, text, boolean)
  to authenticated;
commit;
