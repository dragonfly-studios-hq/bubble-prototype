import type { Bubble } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useLive } from '@/live/LiveProvider';
import { useSwipes } from '@/bubbles/useFold';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { PostCard } from './PostCard';
import { useFeed } from './useFeed';

// Errors that mean this bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

/** What people have shared in one bubble, newest first. Looking at it marks the bubble's posts and plans seen. */
export function PostsTab({ bubble, onSeen, onFold, onGone }: { bubble: Bubble; onSeen(): void; onFold?(away: boolean): void; onGone(): void }) {
  const router = useRouter();
  const swipes = useSwipes(onFold);
  const feed = useFeed(bubble.id);
  const action = useAction();
  const [refreshing, setRefreshing] = useState(false);
  const { refresh } = feed;

  // News arriving while it is open on screen counts as seen too.
  const open = useRef(false);
  useFocusEffect(
    useCallback(() => {
      open.current = true;
      void refresh();
      onSeen();
      return () => {
        open.current = false;
      };
    }, [refresh, onSeen]),
  );
  useLive(['feed', 'events'], () => open.current && onSeen(), bubble.id);

  const gone = feed.code !== null && GONE.has(feed.code);
  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const toggle = (postId: string, key: Parameters<typeof api.setReaction>[1], on: boolean) =>
    void action.run(
      async () => feed.setReactions(postId, await api.setReaction({ postId }, key, on)),
      (error) => {
        if (error.code === 'not_found') void refresh();
      },
    );

  const problem = action.problem ?? (feed.status === 'ready' ? feed.problem : null);
  return (
    <View style={styles.screen}>
      {feed.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{feed.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      ) : (
        <FlatList
          {...swipes}
          // A plan is a post too, so people can reply to it. It is shown under Plans, not here.
          data={feed.items.filter((post) => post.kind !== 'plan')}
          keyExtractor={(post) => post.id}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          onEndReached={() => void feed.loadMore()}
          onEndReachedThreshold={0.6}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
          ListHeaderComponent={
            <View style={styles.header}>
              <Button label="Spill the tea" onPress={() => router.push({ pathname: '/new-post', params: { bubbleId: bubble.id } })} />
              {problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {problem}
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            feed.status === 'loading' ? (
              <ActivityIndicator color={colors.brand} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>No tea yet. Somebody in {bubble.name} must know something.</Text>
            )
          }
          ListFooterComponent={feed.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              busy={action.busy}
              onOpen={() => router.push({ pathname: '/post/[postId]', params: { postId: item.id } })}
              onToggle={(key, on) => toggle(item.id, key, on)}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.gap} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: 20, paddingBottom: 40 },
  header: { gap: 12, marginBottom: 16 },
  gap: { height: 14 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15 },
});
