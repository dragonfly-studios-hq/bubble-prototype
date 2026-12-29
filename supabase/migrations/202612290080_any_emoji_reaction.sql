-- Any emoji can be a reaction in the chat, next to the six emoji and the ten words. An emoji is stored as itself.
-- Posts in the old feed keep their six (set_reaction checks them itself).

-- A listed key, or up to 12 emoji characters (a family or a flag is several joined) and nothing else: no letters, digits or spaces.
create function bubble_private.is_chat_reaction(p_reaction text) returns boolean
language sql immutable set search_path = '' as $$
  select p_reaction in (
    'like', 'love', 'laugh', 'wow', 'sad', 'celebrate',
    'wtf', 'lets_go', 'fr', 'iconic', 'no_way', 'goated', 'ack', 'same', 'ty', 'bless')
  or (char_length(p_reaction) between 1 and 12
    and p_reaction ~ '^[\U0001F000-\U0001FAFF\u2190-\u2BFF\u00A9\u00AE\u203C\u2049\u2122\u2139\u3030\u303D\u3297\u3299\u200D\uFE0F]+$')
$$;

alter table bubble_private.reactions drop constraint reactions_reaction_check;
alter table bubble_private.reactions add constraint reactions_reaction_check check (bubble_private.is_chat_reaction(reaction));

create or replace function public.set_chat_reaction(p_message uuid, p_reaction text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare msg bubble_private.chat_messages;
begin
  perform bubble_private.verified_email();
  perform bubble_private.require_profile();
  if p_reaction is null or not bubble_private.is_chat_reaction(p_reaction) then raise exception 'Choose a reaction.'; end if;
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
