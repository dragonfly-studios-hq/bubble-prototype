import type { Bubble } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';

import { AlbumOffer } from '@/albums/AlbumOffer';
import { useSwipes } from '@/bubbles/useFold';
import { api } from '@/lib/supabase';
import type { Theme } from '@/looks/looks';
import { Composer } from '@/messages/Composer';
import { colors } from '@/theme';
import { draftFrom } from '@/updates/draft';
import { Offer } from '@/updates/Offer';
import { Button } from '@/ui/Button';
import { AddSheet, type AddItem } from './AddSheet';
import { ChatLine } from './ChatLine';
import { MessageActions, useMessageActions } from './MessageActions';
import { rowsOf } from './rules';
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
  onFold?(away: boolean): void;
  /** The bubble turned out not to be available any more. */
  onGone(): void;
};

const GONE = new Set(['forbidden', 'not_found', 'not_member']);

/** The bubble's group chat. */
export function ChatTab({ bubble, userId, theme, extras, watching, onFold, onGone }: Props) {
  const router = useRouter();
  const chat = useChat(bubble.id, watching);
  const [adding, setAdding] = useState<AddItem[] | null>(null);
  // The list is drawn from the bottom, so it scrolls the other way round.
  const swipes = useSwipes(onFold, true);
  const rows = useMemo(() => rowsOf(chat.messages), [chat.messages]);
  const { refresh, replace } = chat;
  const actions = useMessageActions(chat);

  const gone = chat.code !== null && GONE.has(chat.code);
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  const openThread = useCallback((id: string) => router.push({ pathname: '/thread/[messageId]', params: { messageId: id, bubbleId: bubble.id } }), [router, bubble.id]);

  if (chat.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.copy}>{chat.problem}</Text>
        <Button label="Try again" onPress={() => void refresh()} />
      </View>
    );
  }

  const problem = actions.problem ?? chat.problem;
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
          {...swipes}
          onEndReached={() => void chat.loadOlder()}
          onEndReachedThreshold={0.4}
          renderItem={({ item }) => (
            <ChatLine
              onChange={replace}
              onMenu={() => actions.setMenu(item.message)}
              onReact={(key, on) => actions.react(item.message.id, key, on)}
              onStale={() => void refresh()}
              onThread={() => openThread(item.message.id)}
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
        name={bubble.merge ? 'everyone' : bubble.name}
        offer={bubble.merge ? undefined : (draft) => (
          <>
            <Offer bubble={bubble} draft={draft} onMade={chat.sent} theme={theme} />
            {draft.files.length > 0 && !draftFrom(draft.body) ? <AlbumOffer bubbleId={bubble.id} draft={draft} /> : null}
          </>
        )}
        onPlus={(choose) => setAdding([...(choose ? [{ icon: 'photo.on.rectangle', label: 'Photo or video', after: true, run: choose }] : []), ...extras])}
        onSend={async (draft) => {
          chat.sent(await api.sendChat({ bubbleId: bubble.id, ...draft }));
        }}
        target={bubble.id}
        tint={{ background: theme.mine, text: theme.onMine }}
      />
      <AddSheet items={adding} onClose={() => setAdding(null)} />
      <MessageActions actions={actions} bubble={bubble} onThread={openThread} userId={userId} />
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
