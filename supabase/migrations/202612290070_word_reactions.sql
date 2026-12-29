-- Words as reactions in the chat, next to the six emoji: wtf, let's go, fr, iconic, no way, goated, ack, same, ty, bless.
-- They are a fixed list, so a word can't be misused. Posts in the old feed keep their six emoji.

alter table bubble_private.reactions drop constraint reactions_reaction_check;
alter table bubble_private.reactions add constraint reactions_reaction_check check (reaction in (
  'like', 'love', 'laugh', 'wow', 'sad', 'celebrate',
  'wtf', 'lets_go', 'fr', 'iconic', 'no_way', 'goated', 'ack', 'same', 'ty', 'bless'));

create or replace function public.set_chat_reaction(p_message uuid, p_reaction text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare msg bubble_private.chat_messages;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_reaction is null or p_reaction not in (
    'like', 'love', 'laugh', 'wow', 'sad', 'celebrate',
    'wtf', 'lets_go', 'fr', 'iconic', 'no_way', 'goated', 'ack', 'same', 'ty', 'bless') then
    raise exception 'Choose a reaction.'; end if;
  msg := bubble_private.require_chat_message(p_message);
  if p_on then
    insert into bubble_private.reactions (chat_message_id, user_id, reaction) values (p_message, auth.uid(), p_reaction)
      on conflict (chat_message_id, user_id, reaction) where chat_message_id is not null do nothing;
  else
    delete from bubble_private.reactions where user_id = auth.uid() and reaction = p_reaction and chat_message_id = p_message;
  end if;
  perform bubble_private.signal_bubble(msg.bubble_id, 'chat');
  return bubble_private.chat_reactions_json(p_message, auth.uid());
end $$;
