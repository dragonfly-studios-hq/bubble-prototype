import type { ActivityType } from '@bubble/shared';
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { Chips } from '@/feed/Chips';
import { ACTIVITIES, activityLabel, activityText, formatWhen, ratingLabel, ratingSummary } from '@/feed/rules';
import { useRecommendations } from '@/feed/useRecommendations';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

const ALL = 'all';
const FILTERS = [{ key: ALL, label: 'All' }, ...ACTIVITIES.map(({ key, label }) => ({ key: key as string, label }))];
// Errors that mean this bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

export default function Recommendations() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { account, refresh: refreshAccount } = useAccount();
  const [type, setType] = useState<ActivityType | null>(null);
  const history = useRecommendations(id, type);
  const [refreshing, setRefreshing] = useState(false);
  const { refresh } = history;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const gone = history.code !== null && GONE.has(history.code);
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

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: 'Recommendations' }} />
      {history.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{history.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      ) : (
        <FlatList
          data={history.items}
          keyExtractor={(entry) => entry.postId}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          onEndReached={() => void history.loadMore()}
          onEndReachedThreshold={0.6}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
          ListHeaderComponent={
            <View style={styles.header}>
              <Text style={styles.intro}>Activities your bubble has recommended, newest first. Open one to see the conversation.</Text>
              <Chips
                label="Filter by activity"
                options={FILTERS}
                value={type ?? ALL}
                onChange={(key) => setType(key === ALL ? null : (key as ActivityType))}
              />
              {history.problem && history.status === 'ready' ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {history.problem}
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            history.status === 'loading' ? (
              <ActivityIndicator color={colors.brand} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>
                {type
                  ? `No “${activityLabel(type)}” recommendations yet.`
                  : 'No recommendations yet. Share a recommendation when you post to start the history.'}
              </Text>
            )
          }
          ListFooterComponent={history.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
          renderItem={({ item }) => {
            const free = item.activityType === 'did' || item.activityType === 'ask';
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${ratingSummary(item.rating)}: ${activityText({ type: item.activityType, title: item.title })}, by ${item.authorName}`}
                onPress={() => router.push({ pathname: '/post/[postId]', params: { postId: item.postId } })}
                style={styles.row}>
                <Text style={styles.mark}>{item.rating}★</Text>
                <View style={styles.rowText}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.meta}>
                    {ratingLabel(item.rating)} · {item.authorName}
                    {free ? '' : ` · ${activityLabel(item.activityType)}`} · {formatWhen(item.createdAt)}
                  </Text>
                </View>
              </Pressable>
            );
          }}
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
  intro: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  gap: { height: 10 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15 },
  row: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 12, padding: 14 },
  mark: { color: colors.brand, fontSize: 22, fontWeight: '700', textAlign: 'center', width: 28 },
  rowText: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  meta: { color: colors.quiet, fontSize: 13 },
});
