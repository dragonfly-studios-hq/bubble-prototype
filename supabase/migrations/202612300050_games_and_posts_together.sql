-- Games and muting a person were written beside the new front page, and both sides rewrote the same two functions. This
-- leaves the database the same whichever was there first: every kind of news, the games' reminder, and nothing from
-- someone you muted.
begin;

alter table bubble_private.notifications drop constraint notifications_kind_check;
alter table bubble_private.notifications add constraint notifications_kind_check check (kind in ('invitation', 'message', 'reply', 'reminder', 'reaction', 'member_joined', 'event_created', 'event_updated', 'mention', 'chat', 'cohost', 'host_said', 'door_open', 'arrived', 'thanks', 'introduction', 'connected', 'matched', 'sunday', 'lore', 'bet_said', 'bet_settled', 'down', 'merge_ask', 'merge_yes', 'merge_on', 'merge_popped', 'album', 'thread', 'suggested', 'suggestion_yes', 'birthday', 'nudge', 'game', 'photos', 'offer'));

do $$
declare src text; fixed text;
begin
  src := pg_get_functiondef('bubble_private.notification_visible(bubble_private.notifications)'::regprocedure);
  -- The long list of kinds lives in notification_visible_base, and notification_visible adds muting on top of it.
  if position('notification_visible_base' in src) = 0 then
    fixed := replace(src, 'FUNCTION bubble_private.notification_visible(', 'FUNCTION bubble_private.notification_visible_base(');
    if fixed = src then raise exception 'notification_visible changed shape'; end if;
    execute fixed;
    execute $f$
      create or replace function bubble_private.notification_visible(n bubble_private.notifications) returns boolean
      language sql stable security definer set search_path = '' as $v$
        select bubble_private.notification_visible_base(n)
          and not exists (select from bubble_private.person_mutes m where m.user_id = n.user_id and m.muted_id = n.actor_id);
      $v$
    $f$;
  end if;

  src := pg_get_functiondef('bubble_private.notification_visible_base(bubble_private.notifications)'::regprocedure);
  if position('when ''game''' in src) = 0 then
    fixed := replace(src, E'    else false\n', E'    when ''game'' then bubble_private.game_waiting(n.detail::uuid, n.user_id)\n    else false\n');
    if fixed = src then raise exception 'notification_visible_base changed shape'; end if;
    execute fixed;
  end if;

  src := pg_get_functiondef('public.claim_push_jobs(integer)'::regprocedure);
  if position('when ''game''' in src) = 0 then
    fixed := replace(src, E'        when ''nudge'' then ''You asked me to remind you.''\n',
      E'        when ''nudge'' then ''You asked me to remind you.''\n        when ''game'' then ''Today’s round is waiting for you.''\n');
    fixed := replace(fixed, '''suggested'', ''suggestion_yes''', '''suggested'', ''suggestion_yes'', ''game''');
    if position('Today’s round' in fixed) = 0 or position('''suggestion_yes'', ''game''' in fixed) = 0 then raise exception 'claim_push_jobs changed shape'; end if;
    execute fixed;
  end if;
end $$;

revoke all on function bubble_private.notification_visible_base(bubble_private.notifications), bubble_private.notification_visible(bubble_private.notifications) from public, anon, authenticated;
revoke all on function public.claim_push_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_push_jobs(integer) to service_role;

commit;
