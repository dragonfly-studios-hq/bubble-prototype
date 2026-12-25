import { useFocusEffect, useLocalSearchParams, useRouter, Redirect, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { PostCard } from '@/feed/PostCard';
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
  const feed = useFeed(id);
  const action = useAction();
  const [refreshing, setRefreshing] = useState(false);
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
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen
        options={{
          title: '',
          headerTitle: '',
          headerBackVisible: false,
          // The name sits right beside Back, like a chat app, instead of centred.
          headerLeft: () => (
            <View style={styles.headerLeft}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => router.back()} style={styles.back}>
                <Icon name="chevron.left" size={22} color={colors.ink} />
              </Pressable>
              <Glass tint="rgba(122,92,200,0.14)" style={styles.titlePill}>
                <Text accessibilityRole="header" numberOfLines={1} style={styles.titleText}>
                  {bubble.name}
                </Text>
              </Glass>
            </View>
          ),
          headerRight: () => (
            <View style={styles.headerLinks}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Get-togethers"
                hitSlop={8}
                onPress={() => router.push({ pathname: '/events/[bubbleId]', params: { bubbleId: id } })}>
                <Icon name="calendar" size={24} color={colors.ink} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Bubble info: members, invitations and recommendations"
                hitSlop={8}
                onPress={() => router.push({ pathname: '/bubble/[id]', params: { id } })}>
                <Icon name="info.circle" size={24} color={colors.ink} />
              </Pressable>
            </View>
          ),
        }}
      />
      {feed.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{feed.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      ) : (
        <FlatList
          data={feed.items}
          keyExtractor={(post) => post.id}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          onEndReached={() => void feed.loadMore()}
          onEndReachedThreshold={0.6}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
          ListHeaderComponent={
            <View style={styles.header}>
              <Button label="Share an update" onPress={() => router.push({ pathname: '/new-post', params: { bubbleId: id } })} />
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
              <Text style={styles.empty}>No posts yet. Be the first to share something with {bubble.name}.</Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  list: { padding: 20, paddingBottom: 40 },
  header: { gap: 12, marginBottom: 16 },
  gap: { height: 14 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: '#b3261e', fontSize: 15 },
  headerLeft: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  back: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 32 },
  titlePill: { borderColor: 'rgba(255,255,255,0.85)', borderRadius: 20, borderWidth: 1.5, maxWidth: 200 },
  titleText: { color: colors.ink, fontSize: 17, fontWeight: '700', paddingHorizontal: 16, paddingVertical: 6 },
  headerLinks: { flexDirection: 'row', gap: 16 },
});
