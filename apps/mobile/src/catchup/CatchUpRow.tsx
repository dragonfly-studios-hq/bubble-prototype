import type { CatchUpItem } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatWhen } from '@/feed/rules';
import { colors } from '@/theme';
import { describeCatchUp } from './rules';

/** One thing someone else did: who, what, in which bubble and when. A dot marks what you haven't seen. */
export function CatchUpRow({ item, onOpen }: { item: CatchUpItem; onOpen(): void }) {
  const line = describeCatchUp(item);
  const when = formatWhen(item.at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.unread ? 'New' : null, line.headline, line.detail, item.bubble.name, when].filter(Boolean).join(', ')}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.dot, !item.unread && styles.dotSeen]} />
      <View style={styles.text}>
        <Text style={styles.headline}>{line.headline}</Text>
        {line.detail ? <Text style={styles.detail}>{line.detail}</Text> : null}
        <Text style={styles.meta}>{[item.bubble.name, when].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: 12, padding: 16 },
  pressed: { opacity: 0.7 },
  dot: { backgroundColor: colors.brand, borderRadius: 5, height: 10, marginTop: 6, width: 10 },
  dotSeen: { backgroundColor: 'transparent' },
  text: { flex: 1, gap: 2 },
  headline: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  detail: { color: colors.ink, fontSize: 16 },
  meta: { color: colors.quiet, fontSize: 14, marginTop: 2 },
});
