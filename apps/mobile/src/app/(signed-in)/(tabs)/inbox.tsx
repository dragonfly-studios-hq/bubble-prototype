import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatWhen } from '@/feed/rules';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Backdrop } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { initialOf, threadPreviewLine, unreadLabel } from '@/messages/rules';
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New message"
        hitSlop={8}
        onPress={() => router.push('/messages/new')}
        style={({ pressed }) => [styles.compose, pressed && styles.pressed]}>
        <Icon name="square.and.pencil" size={22} color={colors.brand} />
      </Pressable>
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
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.other.displayName}, ${item.unread > 0 ? `${unreadLabel(item.unread)}, ` : ''}${threadPreviewLine(item)}`}
              onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId: item.other.userId } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Avatar initial={initialOf(item.other.displayName)} />
              <View style={styles.text}>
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
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
    </Backdrop>
  );
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  compose: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
  list: { padding: 24 },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  copy: { color: colors.quiet, fontSize: 18, paddingVertical: 12 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, paddingVertical: 12 },
  text: { flex: 1, gap: 3 },
  separator: { backgroundColor: colors.edge, height: StyleSheet.hairlineWidth, marginLeft: 58 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  name: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '500' },
  when: { color: colors.quiet, fontSize: 13 },
  preview: { color: colors.quiet, flex: 1, fontSize: 15, lineHeight: 21 },
  bold: { color: colors.ink, fontWeight: '700' },
});
