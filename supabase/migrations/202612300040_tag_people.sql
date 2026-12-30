begin;

-- Tagging people in a post. The words stay as they were written; who they name is kept beside them.
create table bubble_private.post_tags (
  post_id uuid not null references bubble_private.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  said text not null check (length(said) between 1 and 60),
  primary key (post_id, user_id)
);
create index post_tags_user_idx on bubble_private.post_tags (user_id);
alter table bubble_private.post_tags enable row level security;
revoke all on bubble_private.post_tags from public, anon, authenticated;

-- As before, with who is tagged.
CREATE OR REPLACE FUNCTION bubble_private.front_post_json(p bubble_private.posts, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', p.id, 'kind', case when o.id is not null then 'plan' when p.thing_id is not null then 'rec' else 'tea' end,
    'by', p.author_id, 'at', p.created_at, 'thingId', p.thing_id, 'asks', p.asks,
    'helpers', (select coalesce(jsonb_agg(f.user_id order by f.created_at), '[]'::jsonb) from bubble_private.post_offers f
      where f.post_id = p.id and bubble_private.is_active_member(p.bubble_id, f.user_id) and not bubble_private.is_blocked(p_viewer, f.user_id)),
    'tags', (select coalesce(jsonb_agg(jsonb_build_object('id', g.user_id, 'said', g.said) order by g.said), '[]'::jsonb) from bubble_private.post_tags g
      where g.post_id = p.id and bubble_private.is_active_member(p.bubble_id, g.user_id) and not bubble_private.is_blocked(p_viewer, g.user_id)),
    'title', coalesce(o.title, p.headline, nullif(left(p.body, 120), ''), 'Photos'),
    'body', case when o.id is not null then o.note when p.headline is null and length(p.body) <= 120 then '' else p.body end,
    'photos', bubble_private.photos_json(p.id),
    'canRemove', o.id is null and (p.author_id = p_viewer or bubble_private.is_admin(p.bubble_id, p_viewer)),
    'loves', (select coalesce(jsonb_agg(x.user_id order by x.created_at), '[]'::jsonb) from bubble_private.reactions x
      where x.post_id = p.id and x.reaction = 'love' and not bubble_private.is_blocked(p_viewer, x.user_id)),
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'by', r.author_id, 'text', r.body) order by r.created_at, r.id), '[]'::jsonb)
      from bubble_private.replies r where r.post_id = p.id and not bubble_private.is_blocked(p_viewer, r.author_id)),
    'plan', case when o.id is not null then jsonb_build_object('eventId', o.id, 'date', o.local_date, 'time', to_char(o.local_time, 'HH24:MI'),
      'place', coalesce(o.place, ''),
      'going', (select coalesce(jsonb_agg(v.user_id order by v.updated_at), '[]'::jsonb) from bubble_private.rsvps v
        where v.occurrence_id = o.id and v.response = 'yes' and bubble_private.is_active_member(o.bubble_id, v.user_id) and not bubble_private.is_blocked(p_viewer, v.user_id)),
      'unsure', (select coalesce(jsonb_agg(v.user_id order by v.updated_at), '[]'::jsonb) from bubble_private.rsvps v
        where v.occurrence_id = o.id and v.response = 'maybe' and bubble_private.is_active_member(o.bubble_id, v.user_id) and not bubble_private.is_blocked(p_viewer, v.user_id))) end)
  from (select 1) one left join bubble_private.event_occurrences o on o.post_id = p.id;
$function$;

-- As before, with p_tags: [{"userId", "said"}].
drop function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text);
create function public.post_to_front(p_bubble uuid, p_headline text, p_body text, p_request uuid, p_media uuid[] default '{}',
  p_list text default null, p_score numeric default null, p_ask boolean default false, p_thing text default null, p_tags jsonb default '[]') returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); claim record; pid uuid; tid uuid; head text := btrim(coalesce(p_headline, ''));
  words text := btrim(coalesce(p_body, '')); list text := nullif(btrim(coalesce(p_list, '')), '');
  thing text := coalesce(nullif(btrim(coalesce(p_thing, '')), ''), case when list is not null then head end);
  media uuid[] := coalesce(p_media, '{}'); n integer := cardinality(coalesce(p_media, '{}'));
  tags jsonb := coalesce(p_tags, '[]'); g record;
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
  select * into claim from bubble_private.claim_request('post_to_front', p_request, jsonb_build_object('bubble', p_bubble,
    'headline', head, 'body', words, 'media', to_jsonb(media), 'list', list, 'score', p_score, 'ask', coalesce(p_ask, false), 'thing', thing, 'tags', tags));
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
  insert into bubble_private.posts (bubble_id, author_id, kind, body, headline, thing_id, asks)
    values (p_bubble, uid, 'update', words, head, tid, coalesce(p_ask, false)) returning id into pid;
  insert into bubble_private.attachments (media_id, post_id, position)
    select t.id, pid, (t.o - 1)::smallint from unnest(media) with ordinality t(id, o);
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

-- As before, saying "tagged".
create or replace function public.claim_push_jobs(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        when 'chat' then 'New messages in one of your bubbles.'
        when 'reply' then 'Someone replied to you.'
        when 'mention' then 'Someone tagged you in a post.'
        when 'reaction' then 'Someone reacted to you.'
        when 'member_joined' then 'Someone new joined your bubble.'
        when 'cohost' then 'You’ve been handed the keys.'
        when 'host_said' then 'Your host has something to say.'
        when 'door_open' then 'The door’s open.'
        when 'arrived' then 'Someone’s at the door.'
        when 'thanks' then 'Someone thanked you for hosting.'
        when 'introduction' then 'A friend wants you to meet someone.'
        when 'connected' then 'You both said yes. Say hello.'
        when 'matched' then 'Two people you introduced both said yes.'
        when 'sunday' then 'Sunday’s results are in.'
        when 'lore' then 'Something you said is Lore now.'
        when 'bet_said' then 'Someone says a bet is settled. Agree?'
        when 'bet_settled' then 'A bet has been settled.'
        when 'down' then 'You’re not the only one down tonight.'
        when 'merge_ask' then 'A friend wants to merge bubbles for a night.'
        when 'merge_yes' then 'They said yes. Your merge is on.'
        when 'merge_on' then 'Your bubble is merging with another for a night. You in?'
        when 'merge_popped' then 'Your merge popped. Keep the photos and the people.'
        when 'album' then 'Got photos from last night? Drop them in the album.'
        when 'event_created' then 'A new plan was made.'
        when 'event_updated' then case n.detail when 'poll' then 'Voting is open again on a plan.' else 'A plan was updated.' end
        when 'thread' then 'Someone replied in a thread you’re in.'
        when 'suggested' then 'Someone wants to bring a friend in.'
        when 'suggestion_yes' then 'Your friend can come in. Send them the link.'
        when 'birthday' then 'It’s a friend’s birthday tomorrow.'
        when 'offer' then 'Someone can help.'
        when 'nudge' then 'You asked me to remind you.'
        else case n.detail when '1h' then 'A plan starts within the hour.' when '24h' then 'A plan is coming up tomorrow.' else 'A plan is coming up soon.' end
      end,
      'data', jsonb_strip_nulls(jsonb_build_object('kind', n.kind, 'notificationId', n.id,
        'bubbleId', case when n.kind in ('chat', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_yes', 'merge_popped', 'thread', 'suggested', 'suggestion_yes') then n.bubble_id end,
        'messageId', case when n.kind = 'thread' then n.detail end,
        'eventId', case when n.kind in ('cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'album') then n.event_id end)));
  end loop;
  return result;
end $function$;

revoke all on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.post_to_front(uuid, text, text, uuid, uuid[], text, numeric, boolean, text, jsonb) to authenticated;
commit;
