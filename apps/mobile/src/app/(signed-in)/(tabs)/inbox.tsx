import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Backdrop, Glass } from '@/ui/Glass';

import { formatWhen } from '@/feed/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { threadPreviewLine, unreadLabel } from '@/messages/rules';
import { UnreadBadge } from '@/messages/UnreadBadge';
import { useInbox } from '@/messages/useInbox';

export default function Inbox() {
  const router = useRouter();
  const inbox = useInbox();
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void inbox.refresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  async function onRefresh() {
    setRefreshing(true);
    try {
      await inbox.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  const compose = (
    <View style={styles.head}>
      <Text accessibilityRole="header" style={styles.title}>
        Inbox
      </Text>
      <Button label="New message" onPress={() => router.push('/messages/new')} />
    </View>
  );
  return (
    <Backdrop>
    <SafeAreaView edges={['top']} style={styles.screen}>
      {inbox.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} size="large" />
        </View>
      ) : inbox.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.copy}>{inbox.problem}</Text>
          <Button label="Try again" onPress={() => void inbox.refresh()} />
        </View>
      ) : (
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={inbox.items}
          keyExtractor={(thread) => thread.id ?? thread.other.userId}
          contentContainerStyle={styles.list}
          ListHeaderComponent={compose}
          onEndReached={() => void inbox.loadMore()}
          onEndReachedThreshold={0.4}
          onRefresh={onRefresh}
          refreshing={refreshing}
          ListFooterComponent={inbox.loadingMore ? <ActivityIndicator color={colors.brand} /> : undefined}
          ListEmptyComponent={<Text style={styles.copy}>No messages yet. Start one with someone from your bubbles.</Text>}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.other.displayName}, ${item.unread > 0 ? `${unreadLabel(item.unread)}, ` : ''}${threadPreviewLine(item)}`}
              onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId: item.other.userId } })}
              style={({ pressed }) => [pressed && styles.pressed]}>
              <Glass style={styles.row}>
              <View style={styles.top}>
                <Text numberOfLines={1} style={[styles.name, item.unread > 0 && styles.bold]}>
                  {item.other.displayName}
                </Text>
                <Text style={styles.when}>{item.lastMessageAt ? formatWhen(item.lastMessageAt) : ''}</Text>
              </View>
              <View style={styles.top}>
                <Text numberOfLines={2} style={[styles.preview, item.unread > 0 && styles.bold]}>
                  {threadPreviewLine(item)}
                </Text>
                <UnreadBadge count={item.unread} />
              </View>
              </Glass>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { gap: 12, paddingBottom: 6 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  list: { gap: 10, padding: 20 },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  copy: { color: colors.quiet, fontSize: 18, paddingVertical: 12 },
  row: { gap: 4, padding: 16 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  name: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '600' },
  when: { color: colors.quiet, fontSize: 13 },
  preview: { color: colors.quiet, flex: 1, fontSize: 16, lineHeight: 22 },
  bold: { color: colors.ink, fontWeight: '700' },
});
