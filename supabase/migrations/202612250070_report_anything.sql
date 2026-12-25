-- Reporting covers everything people write, not only posts and messages.
--
-- In a bubble: things on the List, members' questions, get-togethers and their pictures, a host's words and what the house
-- needs, thank-you notes and Lore.
-- These go to the bubble's admins. A line sent to one person, with an introduction or a merge, belongs to no bubble they
-- share, so it goes to the operator's queue with private messages.
begin;

alter table bubble_private.reports drop constraint reports_kind_check, drop constraint reports_check;
alter table bubble_private.reports
  -- What was reported, when it isn't one of the older kinds. No foreign key: words_of finds it, or finds it gone.
  add column words_id uuid,
  add constraint reports_kind_check check (kind in ('post', 'reply', 'message', 'chat', 'list', 'question', 'words', 'need',
    'thanks', 'lore', 'event', 'picture', 'introduction', 'merge_ask')),
  add constraint reports_place_check check ((kind in ('message', 'introduction', 'merge_ask')) = (bubble_id is null)),
  add constraint reports_words_check check ((kind in ('post', 'reply', 'message', 'chat')) = (words_id is null));
create index on bubble_private.reports (created_at, id) where status = 'open' and bubble_id is null;

-- Where something was written, by whom, and what it says now. No row once it is gone. Host words and thank-you notes are
-- found by their get-together, and a thank-you also by its author.
create function bubble_private.words_of(p_kind text, p_id uuid, p_author uuid)
  returns table (bubble_id uuid, author_id uuid, said text, event_id uuid)
language sql stable set search_path = '' as $$
  select i.bubble_id, i.added_by, i.title, null::uuid from bubble_private.list_items i where p_kind = 'list' and i.id = p_id
  union all
  select q.bubble_id, q.author_id, q.prompt || case when q.kind = 'either' then ' ' || q.option_a || ' / ' || q.option_b else '' end, null
    from bubble_private.questions q where p_kind = 'question' and q.id = p_id and q.author_id is not null
  union all
  select o.bubble_id, coalesce(d.words_by, o.organizer_id), d.words, o.id from bubble_private.event_doors d
    join bubble_private.event_occurrences o on o.id = d.occurrence_id
    where p_kind = 'words' and o.id = p_id and d.words is not null
  union all
  select o.bubble_id, o.organizer_id, n.title, o.id from bubble_private.event_needs n
    join bubble_private.event_occurrences o on o.id = n.occurrence_id where p_kind = 'need' and n.id = p_id
  union all
  select o.bubble_id, t.user_id, t.note, o.id from bubble_private.event_thanks t
    join bubble_private.event_occurrences o on o.id = t.occurrence_id
    where p_kind = 'thanks' and o.id = p_id and t.user_id = p_author and t.note <> ''
  union all
  select l.bubble_id, coalesce(c.sender_id, l.added_by),
      coalesce(l.body, c.body) || case when l.context <> '' then ' (' || l.context || ')' else '' end, null
    from bubble_private.lore l left join bubble_private.chat_messages c on c.id = l.chat_message_id
    where p_kind = 'lore' and l.id = p_id
  union all
  select o.bubble_id, o.organizer_id, concat_ws(E'\n', o.title, nullif(o.note, ''), o.place, o.link), o.id
    from bubble_private.event_occurrences o where p_kind = 'event' and o.id = p_id
  union all
  select o.bubble_id, m.owner_id, case when m.content_type like 'video/%' then 'A video from ' else 'A photo from ' end || o.title, o.id
    from bubble_private.attachments t join bubble_private.media_objects m on m.id = t.media_id
    join bubble_private.event_occurrences o on o.id = t.occurrence_id where p_kind = 'picture' and t.media_id = p_id
  union all
  select null, i.introducer_id, i.why, null from bubble_private.introductions i where p_kind = 'introduction' and i.id = p_id and i.why <> ''
  union all
  select null, a.asked_by, a.words, null from bubble_private.merge_asks a where p_kind = 'merge_ask' and a.id = p_id and a.words <> '';
$$;

-- Reports something somebody wrote. Safe to repeat. p_author is only for a thank-you note.
create function public.report_words(p_kind text, p_id uuid, p_author uuid, p_reason text, p_detail text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); w record; rkey text; rid uuid; admin_id uuid; note text := btrim(coalesce(p_detail, ''));
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'other') then
    raise exception 'Choose a reason.'; end if;
  if length(note) > 500 then raise exception 'Use up to 500 characters of detail.'; end if;
  select * into w from bubble_private.words_of(p_kind, p_id, p_author);
  -- Only what you can see: in a bubble you are in, or sent to you.
  if not found or coalesce(bubble_private.is_blocked(uid, w.author_id), false) or not (case p_kind
      when 'introduction' then exists (select from bubble_private.introductions i where i.id = p_id and uid in (i.user_a, i.user_b, i.introducer_id))
      when 'merge_ask' then exists (select from bubble_private.merge_asks a where a.id = p_id and uid in (a.asked_user, a.asked_by))
      when 'lore' then exists (select from bubble_private.lore l where l.id = p_id and bubble_private.can_see_lore(l, uid))
      else bubble_private.is_active_member(w.bubble_id, uid)
        and exists (select from bubble_private.bubbles b where b.id = w.bubble_id and b.status = 'active') end) then
    raise exception 'Content not found.'; end if;
  if w.author_id = uid then raise exception 'You can’t report your own words.'; end if;

  rkey := p_kind || ':' || p_id || case when p_kind = 'thanks' then ':' || p_author else '' end;
  select x.id into rid from bubble_private.reports x where x.reporter_id = uid and x.target_key = rkey and x.status = 'open';
  if rid is not null then return jsonb_build_object('id', rid, 'status', 'received'); end if;
  if (select count(*) from bubble_private.reports x where x.reporter_id = uid and x.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have sent a lot of reports today. Try again tomorrow.'; end if;
  insert into bubble_private.reports (kind, reporter_id, author_id, bubble_id, words_id, target_key, reason, detail, excerpt)
    values (p_kind, uid, w.author_id, w.bubble_id, p_id, rkey, p_reason, note, left(w.said, 300))
    returning id into rid;
  if w.bubble_id is not null then
    for admin_id in select m.user_id from bubble_private.members m
        where m.bubble_id = w.bubble_id and m.status = 'active' and m.role = 'admin' and m.user_id <> uid loop
      perform bubble_private.signal_user(admin_id, 'members', w.bubble_id);
    end loop;
  end if;
  return jsonb_build_object('id', rid, 'status', 'received');
end $$;

create or replace function public.list_reports(p_bubble uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform bubble_private.verified_email();
  if not bubble_private.is_admin(p_bubble, auth.uid()) then raise exception 'Only a bubble admin can see reports.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'reason', r.reason, 'detail', r.detail,
      'excerpt', coalesce(case r.kind when 'post' then (select p.body from bubble_private.posts p where p.id = r.post_id)
        when 'chat' then (select c.body from bubble_private.chat_messages c where c.id = r.chat_message_id)
        when 'reply' then (select x.body from bubble_private.replies x where x.id = r.reply_id)
        else w.said end, r.excerpt),
      'postId', coalesce(r.post_id, (select x.post_id from bubble_private.replies x where x.id = r.reply_id)),
      'replyId', r.reply_id, 'eventId', w.event_id, 'createdAt', r.created_at,
      'author', (select jsonb_build_object('userId', a.user_id, 'displayName', a.display_name)
        from bubble_private.profiles a where a.user_id = r.author_id)) order by r.created_at, r.id)
    from bubble_private.reports r
      left join lateral bubble_private.words_of(r.kind, r.words_id, r.author_id) w on r.words_id is not null
    where r.bubble_id = p_bubble and r.status = 'open'
      and (r.post_id is not null or r.reply_id is not null or r.chat_message_id is not null or w.said is not null)), '[]'::jsonb);
end $$;

create or replace function public.resolve_report(p_report uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare r bubble_private.reports;
begin
  perform bubble_private.verified_email();
  if p_action is null or p_action not in ('remove', 'dismiss') then raise exception 'Choose remove or keep.'; end if;
  select * into r from bubble_private.reports where id = p_report and bubble_id is not null;
  if not found then raise exception 'Report not found.'; end if;
  perform bubble_private.lock_bubble(r.bubble_id);
  if not bubble_private.is_admin(r.bubble_id, auth.uid()) then raise exception 'Only a bubble admin can review reports.'; end if;
  select * into r from bubble_private.reports where id = p_report;
  if r.status <> 'open' then return; end if;
  if p_action = 'remove' then
    case r.kind
      when 'post' then delete from bubble_private.posts where id = r.post_id;
      when 'reply' then delete from bubble_private.replies where id = r.reply_id;
      when 'chat' then delete from bubble_private.chat_messages where id = r.chat_message_id;
      when 'list' then delete from bubble_private.list_items where id = r.words_id;
      when 'question' then delete from bubble_private.questions where id = r.words_id;
      when 'words' then update bubble_private.event_doors set words = null, words_by = null, words_at = null where occurrence_id = r.words_id;
      when 'need' then delete from bubble_private.event_needs where id = r.words_id;
      when 'event' then delete from bubble_private.event_occurrences where id = r.words_id;
      when 'picture' then delete from bubble_private.attachments where media_id = r.words_id and occurrence_id is not null;
      -- The thanks still counts; only what was written goes.
      when 'thanks' then update bubble_private.event_thanks set note = '' where occurrence_id = r.words_id and user_id = r.author_id;
      when 'lore' then
        -- Lore kept from the chat goes from both places, or it would still be there to read.
        delete from bubble_private.chat_messages c using bubble_private.lore l where l.id = r.words_id and c.id = l.chat_message_id;
        delete from bubble_private.lore where id = r.words_id;
    end case;
  end if;
  update bubble_private.reports set status = case when p_action = 'remove' then 'actioned' else 'dismissed' end,
      resolved_at = now(), resolved_by = auth.uid()
    where target_key = r.target_key and status = 'open';
end $$;

-- Reports about things sent to one person, for the beta operator (service role only).
create or replace function public.operator_reports(p_limit integer default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'reason', t.reason, 'detail', t.detail, 'excerpt', t.excerpt,
      'reporterId', t.reporter_id, 'authorId', t.author_id, 'messageId', t.message_id, 'createdAt', t.created_at)
    order by t.created_at, t.id), '[]'::jsonb)
  from (select * from bubble_private.reports where bubble_id is null and status = 'open'
    order by created_at, id limit least(greatest(coalesce(p_limit, 50), 1), 200)) t;
$$;

create or replace function public.close_operator_report(p_report uuid, p_outcome text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('dismissed', 'actioned') then raise exception 'Choose dismissed or actioned.'; end if;
  update bubble_private.reports set status = p_outcome, resolved_at = now(), excerpt = null, detail = ''
    where id = p_report and bubble_id is null and status = 'open';
  if not found then raise exception 'Report not found.'; end if;
end $$;

revoke all on all functions in schema bubble_private from public, anon, authenticated;
revoke all on function public.report_words(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_words(text, uuid, uuid, text, text) to authenticated;
commit;
