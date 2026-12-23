import type { HomeThread } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { UnreadBadge } from '@/messages/UnreadBadge';
import { threadMeta, threadPreview, threadTitle } from './rules';

/** A recent conversation, labelled with where it came from: a bubble, or a direct message. */
export function ThreadRow({ thread, onPress }: { thread: HomeThread; onPress(): void }) {
  const preview = threadPreview(thread);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${threadTitle(thread)}, ${threadMeta(thread)}, ${preview}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text style={styles.source}>{threadTitle(thread)}</Text>
        {thread.source === 'dm' ? <UnreadBadge count={thread.thread.unread} /> : null}
        <Text style={styles.badge}>{thread.source === 'dm' ? 'Message' : 'Bubble'}</Text>
      </View>
      <Text numberOfLines={2} style={styles.preview}>
        {preview}
      </Text>
      <Text style={styles.meta}>{threadMeta(thread)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 4, padding: 16 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  source: { color: colors.brand, flex: 1, fontSize: 14, fontWeight: '700' },
  badge: { backgroundColor: colors.wash, borderRadius: 10, color: colors.brand, fontSize: 12, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  preview: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  meta: { color: colors.quiet, fontSize: 14 },
});
