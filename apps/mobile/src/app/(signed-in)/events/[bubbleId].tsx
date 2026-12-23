import type { EventScope } from '@bubble/shared';
import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { EventCard } from '@/events/EventCard';
import { SCOPES } from '@/events/rules';
import { useEvents } from '@/events/useEvents';
import { Chips } from '@/feed/Chips';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

// Errors that mean this bubble is no longer available to the person.
const GONE = new Set(['forbidden', 'not_found', 'not_member']);

const EMPTY: Record<EventScope, string> = {
  upcoming: 'Nothing is planned yet. Suggest a get-together for your bubble.',
  proposed: 'No dates are being decided right now.',
  past: 'Past gatherings will show up here.',
};

export default function Events() {
  const { bubbleId, scope: initial } = useLocalSearchParams<{ bubbleId: string; scope?: EventScope }>();
  const router = useRouter();
  const { account, refresh: refreshAccount } = useAccount();
  const [scope, setScope] = useState<EventScope>(initial && SCOPES.some((s) => s.key === initial) ? initial : 'upcoming');
  const events = useEvents(bubbleId, scope);
  const [refreshing, setRefreshing] = useState(false);
  const { refresh } = events;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const gone = events.code !== null && GONE.has(events.code);
  useEffect(() => {
    if (gone) void refreshAccount();
  }, [gone, refreshAccount]);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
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
      <Stack.Screen options={{ title: `${bubble.name} events` }} />
      {events.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{events.problem}</Text>
          <Button label="Try again" onPress={() => void refresh()} />
        </View>
      ) : (
        <FlatList
          data={events.items}
          keyExtractor={(event) => event.id}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          onEndReached={() => void events.loadMore()}
          onEndReachedThreshold={0.6}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
          ListHeaderComponent={
            <View style={styles.header}>
              <Button label="Plan a get-together" onPress={() => router.push({ pathname: '/new-event', params: { bubbleId } })} />
              <Chips<EventScope> label="Show" options={SCOPES} value={scope} onChange={setScope} />
              {events.status === 'ready' && events.problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {events.problem}
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            events.status === 'loading' ? (
              <ActivityIndicator color={colors.brand} style={styles.spinner} />
            ) : (
              <Text style={styles.empty}>{EMPTY[scope]}</Text>
            )
          }
          ListFooterComponent={events.loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : undefined}
          renderItem={({ item }) => (
            <EventCard event={item} onPress={() => router.push({ pathname: '/event/[eventId]', params: { eventId: item.id } })} />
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
  gap: { height: 12 },
  center: { flex: 1, gap: 16, justifyContent: 'center', padding: 28 },
  spinner: { marginVertical: 24 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  error: { color: '#b3261e', fontSize: 15 },
});
