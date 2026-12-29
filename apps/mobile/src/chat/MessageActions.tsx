import type { Bubble, ChatMessage, ChatReactionKey, ChatUpdate, ReactionSummary, ReportTarget } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { api } from '@/lib/supabase';
import { fitsList } from '@/list/rules';
import { ReportSheet } from '@/safety/ReportSheet';
import { ShareSheet } from '@/updates/ShareSheet';
import { useAction } from '@/ui/useAction';
import { MessageMenu } from './MessageMenu';

type Source = { refresh(): Promise<void>; setReactions(id: string, reactions: ReactionSummary[]): void; removed(id: string): void };

/** Reacting to and deleting messages, for the chat and for a thread. */
export function useMessageActions({ refresh, setReactions, removed }: Source) {
  const { run, problem } = useAction();
  const [menu, setMenu] = useState<ChatMessage | null>(null);
  const react = useCallback(
    (id: string, key: ChatReactionKey, on: boolean) =>
      void run(
        async () => setReactions(id, await api.setChatReaction(id, key, on)),
        (error) => {
          if (error.code === 'not_found') void refresh();
        },
      ),
    [run, refresh, setReactions],
  );
  const confirmDelete = (message: ChatMessage) =>
    Alert.alert(message.plan ? 'Take this card out of the chat?' : 'Delete this message?', message.plan ? 'The plan itself stays in Plans.' : message.thread ? 'It disappears for everyone, and the replies to it move to the chat.' : 'It disappears for everyone in the bubble.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await api.deleteChatMessage(message.id);
            removed(message.id);
          }),
      },
    ]);
  return { problem, menu, setMenu, react, confirmDelete };
}

type Props = { bubble: Bubble; userId: string; actions: ReturnType<typeof useMessageActions>; /** Left out inside a thread. */ onThread?(messageId: string): void };

/** The menu a held message opens. */
export function MessageActions({ bubble, userId, actions, onThread }: Props) {
  const router = useRouter();
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [sharing, setSharing] = useState<ChatUpdate | null>(null);
  const { menu, setMenu, react, confirmDelete } = actions;
  const mine = menu?.senderId === userId;
  // Somebody else's card is theirs to file: you can answer it, react or report it.
  const words = menu && !menu.bet && !menu.update && !menu.plan;
  return (
    <>
      <MessageMenu
        canDelete={menu !== null && (menu.senderId === userId || bubble.role === 'admin')}
        message={menu}
        mine={mine}
        onAnswer={onThread && menu ? () => onThread(menu.id) : undefined}
        onPrivate={
          menu && !mine && !bubble.merge
            ? () => router.push({ pathname: '/messages/[userId]', params: { userId: menu.senderId, chatId: menu.id, about: `${menu.senderName}’s ${words ? 'message' : 'card'}` } })
            : undefined
        }
        onClose={() => setMenu(null)}
        onDelete={() => menu && confirmDelete(menu)}
        onList={
          menu && words && !bubble.merge && fitsList(menu.body)
            ? () => router.push({ pathname: '/add-to-list/[bubbleId]', params: { bubbleId: bubble.id, title: menu.body.trim() } })
            : undefined
        }
        onKeep={
          menu && !menu.lore && !menu.plan && !bubble.merge && (mine || !menu.update)
            ? () =>
                router.push({
                  pathname: '/keep/[bubbleId]',
                  params: { bubbleId: bubble.id, messageId: menu.id, quote: menu.body, by: menu.senderId === userId ? 'You' : menu.senderName },
                })
            : undefined
        }
        onReact={(key, on) => menu && react(menu.id, key, on)}
        onShare={menu?.update && menu.senderId === userId ? () => setSharing(menu.update) : undefined}
        onReport={() => menu && setReporting({ chatMessageId: menu.id })}
      />
      <ShareSheet from={bubble.id} onClose={() => setSharing(null)} update={sharing} />
      <ReportSheet onClose={() => setReporting(null)} target={reporting} />
    </>
  );
}
