import type { Bubble, ChatMessage, ReactionKey, ReportTarget } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { fitsList } from '@/list/rules';
import type { Theme } from '@/looks/looks';
import { AnswerBar } from '@/messages/AnswerBar';
import { Composer } from '@/messages/Composer';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { AddSheet, type AddItem } from './AddSheet';
import { ChatLine } from './ChatLine';
import { MessageMenu } from './MessageMenu';
import { chatSummary, rowsOf } from './rules';
import { useChat } from './useChat';

type Props = {
  bubble: Bubble;
  userId: string;
  theme: Theme;
  /** What the plus offers besides photos. */
  extras: AddItem[];
  /** On screen right now, so new messages count as read. */
  watching: boolean;
  /** A swipe up (true) or down (false) through the messages. */
  onFold(away: boolean): void;
  /** The bubble turned out not to be available any more. */
  onGone(): void;
};

const GONE = new Set(['forbidden', 'not_found', 'not_member']);

/** The bubble's group chat. */
export function ChatTab({ bubble, userId, theme, extras, watching, onFold, onGone }: Props) {
  const router = useRouter();
  const chat = useChat(bubble.id, watching);
  const action = useAction();
  const [menu, setMenu] = useState<ChatMessage | null>(null);
  const [adding, setAdding] = useState<AddItem[] | null>(null);
  const [answering, setAnswering] = useState<ChatMessage | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const dragFrom = useRef<number | null>(null);
  const rows = useMemo(() => rowsOf(chat.messages), [chat.messages]);
  const { run } = action;
  const { refresh, setReactions, replace, removed } = chat;

  const gone = chat.code !== null && GONE.has(chat.code);
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  const react = useCallback(
    (id: string, key: ReactionKey, on: boolean) =>
      void run(
        async () => setReactions(id, await api.setChatReaction(id, key, on)),
        (error) => {
          if (error.code === 'not_found') void refresh();
        },
      ),
    [run, refresh, setReactions],
  );

  const confirmDelete = (message: ChatMessage) =>
    Alert.alert('Delete this message?', 'It disappears for everyone in the bubble.', [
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

  if (chat.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.copy}>{chat.problem}</Text>
        <Button label="Try again" onPress={() => void refresh()} />
      </View>
    );
  }

  const problem = action.problem ?? chat.problem;
  return (
    <View style={styles.fill}>
      {chat.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>It’s quiet in here.</Text>
          <Text style={styles.copy}>
            {bubble.merge ? 'Be the one who says hello. People join as they say yes.' : bubble.members.length > 1 ? `Say something to ${bubble.name}.` : 'Invite your people, then say something.'}
          </Text>
        </View>
      ) : (
        <FlatList
          // Newest first, drawn from the bottom, so older messages load as the person scrolls up.
          inverted
          contentContainerStyle={styles.list}
          data={rows}
          keyExtractor={(row) => row.message.id}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={chat.loadingOlder ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
          // The list is upside down, so a finger moving up makes the offset smaller. Only the finger counts, not the glide or the bounce after it.
          onScroll={({ nativeEvent }) => {
            if (dragFrom.current === null) return;
            const moved = nativeEvent.contentOffset.y - dragFrom.current;
            if (Math.abs(moved) > 24) onFold(moved < 0);
          }}
          onScrollBeginDrag={({ nativeEvent }) => (dragFrom.current = nativeEvent.contentOffset.y)}
          onScrollEndDrag={() => (dragFrom.current = null)}
          scrollEventThrottle={16}
          onEndReached={() => void chat.loadOlder()}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => (
            <ChatLine
              onChange={replace}
              onMenu={() => setMenu(item.message)}
              onReact={(key, on) => react(item.message.id, key, on)}
              onStale={() => void refresh()}
              row={item}
              theme={theme}
              userId={userId}
            />
          )}
        />
      )}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <Composer
        context={
          answering ? (
            <AnswerBar
              dropLabel="Stop answering this message"
              excerpt={chatSummary(answering)}
              onDrop={() => setAnswering(null)}
              title={`Answering ${answering.senderId === userId ? 'yourself' : answering.senderName}`}
            />
          ) : null
        }
        name={bubble.merge ? 'everyone' : bubble.name}
        onPlus={(choose) => setAdding([...(choose ? [{ icon: 'photo.on.rectangle', label: 'Photo or video', after: true, run: choose }] : []), ...extras])}
        onSend={async (draft) => {
          chat.sent(await api.sendChat({ bubbleId: bubble.id, replyToId: answering?.id ?? null, ...draft }));
          setAnswering(null);
        }}
        scope={answering?.id ?? ''}
        target={bubble.id}
        tint={{ background: theme.mine, text: theme.onMine }}
      />
      <AddSheet items={adding} onClose={() => setAdding(null)} />
      <MessageMenu
        canDelete={menu !== null && (menu.senderId === userId || bubble.role === 'admin')}
        message={menu}
        mine={menu?.senderId === userId}
        onAnswer={() => setAnswering(menu)}
        onClose={() => setMenu(null)}
        onDelete={() => menu && confirmDelete(menu)}
        onList={
          menu && !menu.bet && !bubble.merge && fitsList(menu.body)
            ? () => router.push({ pathname: '/add-to-list/[bubbleId]', params: { bubbleId: bubble.id, title: menu.body.trim() } })
            : undefined
        }
        onKeep={
          menu && !menu.lore && !bubble.merge
            ? () =>
                router.push({
                  pathname: '/keep/[bubbleId]',
                  params: { bubbleId: bubble.id, messageId: menu.id, quote: menu.body, by: menu.senderId === userId ? 'You' : menu.senderName },
                })
            : undefined
        }
        onReact={(key, on) => menu && react(menu.id, key, on)}
        onReport={() => menu && setReporting({ chatMessageId: menu.id })}
      />
      <ReportSheet onClose={() => setReporting(null)} target={reporting} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingBottom: 12, paddingTop: 8 },
  center: { alignItems: 'center', flex: 1, gap: 6, justifyContent: 'center', padding: 28 },
  empty: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  spinner: { paddingVertical: 16 },
  error: { color: colors.danger, fontSize: 14, paddingHorizontal: 16, paddingVertical: 4 },
});
