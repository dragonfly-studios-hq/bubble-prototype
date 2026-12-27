import { useFocusEffect, useLocalSearchParams, useRouter, Redirect, Stack } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { ChatComposer } from '@/feed/ChatComposer';
import { ChatMessage } from '@/feed/ChatMessage';
import { dayLabel, startsDay } from '@/feed/rules';
import { useFeed } from '@/feed/useFeed';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';

// Errors that mean this bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

export default function Feed() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { account, refresh: refreshAccount } = useAccount();
  const { session } = useAuth();
  const myId = session?.user.id ?? null;
  const feed = useFeed(id);
  const action = useAction();
  const { refresh } = feed;

  // Opening a bubble marks it seen, and so does news arriving while it is open on screen. Only a marker: failing is fine.
  const open = useRef(false);
  const markSeen = useCallback(async () => {
    try {
      await api.markBubbleSeen(id);
    } catch {
      return;
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      open.current = true;
      void refresh();
      void markSeen();
      return () => {
        open.current = false;
      };
    }, [refresh, markSeen]),
  );
  useLive(['feed', 'events'], () => open.current && void markSeen(), id);

  const gone = feed.code !== null && GONE.has(feed.code);
  useEffect(() => {
    if (gone) void refreshAccount();
  }, [gone, refreshAccount]);

  const bubble = account?.bubbles.find((b) => b.id === id);
  if (!bubble) return <Redirect href="/" />;

  const toggle = (postId: string, key: Parameters<typeof api.setReaction>[1], on: boolean) =>
    void action.run(
      async () => feed.setReactions(postId, await api.setReaction({ postId }, key, on)),
      (error) => {
        if (error.code === 'not_found') void refresh();
      },
    );

  const problem = action.problem ?? (feed.status === 'ready' ? feed.problem : null);
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen
        options={{
          title: '',
          // The name sits in the middle of the header, in glass; tapping it opens the bubble's info.
          headerTitle: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${bubble.name}. Bubble info: members, invitations and recommendations`}
              hitSlop={8}
              onPress={() => router.push({ pathname: '/bubble/[id]', params: { id } })}>
              <Glass tint="rgba(122,92,200,0.14)" style={styles.titlePill}>
                <Text numberOfLines={1} style={styles.titleText}>
                  {bubble.name}
                </Text>
              </Glass>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Plans"
              hitSlop={8}
              onPress={() => router.push({ pathname: '/events/[bubbleId]', params: { bubbleId: id } })}>
              <Icon name="calendar" size={24} color={colors.ink} />
            </Pressable>
          ),
        }}
      />
      {feed.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{feed.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0} style={styles.flex}>
          <FlatList
            // Newest first, drawn from the bottom like a chat, so older messages load as the person scrolls up.
            inverted
            data={feed.items}
            keyExtractor={(post) => post.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onEndReached={() => void feed.loadMore()}
            onEndReachedThreshold={0.4}
            ListHeaderComponent={
              problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {problem}
                </Text>
              ) : undefined
            }
            ListEmptyComponent={
              feed.status === 'loading' ? (
                <ActivityIndicator color={colors.brand} style={styles.spinner} />
              ) : (
                // An inverted list flips its children, so this is flipped back to read normally.
                <Text style={[styles.empty, styles.flip]}>No messages yet. Say something to {bubble.name}.</Text>
              )
            }
            ListFooterComponent={feed.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
            renderItem={({ item, index }) => (
              <View style={styles.cell}>
                {startsDay(feed.items, index) ? (
                  <Text accessibilityRole="header" style={styles.day}>
                    {dayLabel(item.createdAt)}
                  </Text>
                ) : null}
                <ChatMessage
                  post={item}
                  mine={item.authorId === myId}
                  busy={action.busy}
                  onOpen={() =>
                    item.plan
                      ? router.push({ pathname: '/event/[eventId]', params: { eventId: item.plan.id } })
                      : router.push({ pathname: '/post/[postId]', params: { postId: item.id } })
                  }
                  onToggle={(key, on) => toggle(item.id, key, on)}
                />
              </View>
            )}
          />
          <ChatComposer bubbleId={id} bubbleName={bubble.name} onSent={() => void refresh()} />
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  list: { padding: 16 },
  cell: { gap: 12, paddingVertical: 5 },
  day: {
    alignSelf: 'center',
    backgroundColor: colors.wash,
    borderRadius: 12,
    color: colors.quiet,
    fontSize: 13,
    fontWeight: '700',
    marginVertical: 8,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  flip: { transform: [{ scaleY: -1 }] },
  error: { color: colors.danger, fontSize: 15, paddingVertical: 8 },
  titlePill: { borderColor: 'rgba(255,255,255,0.85)', borderRadius: 20, borderWidth: 1.5, maxWidth: 220 },
  titleText: { color: colors.ink, fontSize: 17, fontWeight: '700', paddingHorizontal: 16, paddingVertical: 6 },
});
