import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAgentOn } from '@/agent/useAgent';
import { formatWhen } from '@/feed/rules';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Backdrop } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { ScreenTitle } from '@/ui/ScreenTitle';
import { initialOf, threadPreviewLine, unreadLabel } from '@/messages/rules';
import { UnreadBadge } from '@/messages/UnreadBadge';
import { useInbox } from '@/messages/useInbox';

export default function Inbox() {
  const router = useRouter();
  const inbox = useInbox();
  const agentOn = useAgentOn();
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
      <ScreenTitle
        title="Chats"
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New message"
            hitSlop={8}
            onPress={() => router.push('/messages/new')}
            style={({ pressed }) => [styles.compose, pressed && styles.pressed]}>
            <Icon name="square.and.pencil" size={22} color={colors.ink} />
          </Pressable>
        }
      />
      {agentOn ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Ask bubbled" onPress={() => router.push('/agent')} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Icon name="bubbles.and.sparkles" size={26} color={colors.ink} />
          <View style={styles.text}>
            <Text style={styles.name}>bubbled</Text>
            <Text style={styles.preview}>Ask me to remind you of something</Text>
          </View>
        </Pressable>
      ) : null}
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
              <Avatar initial={initialOf(item.other.displayName)} seed={item.other.userId} />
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

const Separator = () => <Divider inset={58} />;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { paddingBottom: 12 },
  compose: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
  list: { paddingHorizontal: 24, paddingVertical: 16 },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  copy: { color: colors.quiet, fontSize: 18, paddingVertical: 12 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, paddingVertical: 14 },
  text: { flex: 1, gap: 3 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  name: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '500' },
  when: { color: colors.quiet, fontSize: 13 },
  preview: { color: colors.quiet, flex: 1, fontSize: 15, lineHeight: 21 },
  bold: { color: colors.ink, fontWeight: '700' },
});
