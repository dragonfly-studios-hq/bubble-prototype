import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatWhen } from '@/feed/rules';
import { describeNotification } from '@/notifications/rules';
import { PushCard } from '@/notifications/PushCard';
import { useNotifications } from '@/notifications/useNotifications';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useLines } from '@/ui/useLines';

export default function Notifications() {
  const lines = useLines();
  const router = useRouter();
  const list = useNotifications();
  const [refreshing, setRefreshing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void list.refresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  async function onRefresh() {
    setRefreshing(true);
    try {
      await list.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function markAll() {
    setProblem(null);
    try {
      await list.markRead();
    } catch {
      setProblem('We couldn’t mark those as read. Try again.');
    }
  }

  const header = (
    <View style={styles.header}>
      <PushCard />
      {list.unread > 0 ? <Button label="Mark all as read" variant="quiet" onPress={() => void markAll()} /> : null}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: 'Notifications' }} />
      {list.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} size="large" />
        </View>
      ) : list.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.copy}>{list.problem}</Text>
          <Button label="Try again" onPress={() => void list.refresh()} />
        </View>
      ) : (
        <FlatList
          data={list.items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={header}
          onEndReached={() => void list.loadMore()}
          onEndReachedThreshold={0.4}
          onRefresh={onRefresh}
          refreshing={refreshing}
          ListFooterComponent={list.loadingMore ? <ActivityIndicator color={colors.brand} /> : undefined}
          ListEmptyComponent={<Text style={styles.copy}>Nothing new. Replies, reactions, new members, plans and reminders show up here.</Text>}
          renderItem={({ item }) => {
            const line = describeNotification(item);
            const unread = !item.readAt;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${unread ? 'Unread, ' : ''}${line.title}${line.detail ? `, ${line.detail}` : ''}`}
                onPress={() => {
                  if (unread) void list.markRead([item.id]).catch(() => undefined);
                  router.push(line.href);
                }}
                style={({ pressed }) => [styles.row, unread && lines.chosen, pressed && styles.pressed]}>
                <View style={styles.top}>
                  <Text style={[styles.title, unread && styles.bold]}>{line.title}</Text>
                  {unread ? <View style={styles.dot} /> : null}
                </View>
                <Text style={styles.meta}>{[line.detail, formatWhen(item.createdAt)].filter(Boolean).join(' · ')}</Text>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  list: { gap: 12, padding: 20 },
  header: { gap: 12 },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 22 },
  error: { color: colors.danger, fontSize: 15 },
  row: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 4, padding: 16 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  title: { color: colors.ink, flex: 1, fontSize: 17 },
  bold: { fontWeight: '700' },
  dot: { backgroundColor: colors.brand, borderRadius: 5, height: 10, width: 10 },
  meta: { color: colors.quiet, fontSize: 14 },
});
