import type { ListItem } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { categoryLabel, winners } from './rules';

/** The group's favorite of each kind, out of its List. */
export function Winners({ items, onOpen }: { items: ListItem[]; onOpen(item: ListItem): void }) {
  return (
    <View>
      {winners(items).map((item) => (
        <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Best in ${categoryLabel(item.category)}: ${item.title}, from ${item.addedBy.displayName}`} onPress={() => onOpen(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Text style={styles.kind}>{categoryLabel(item.category)}</Text>
          <Text numberOfLines={2} style={styles.title}>
            {item.title}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'baseline', flexDirection: 'row', gap: 12, minHeight: 44, paddingVertical: 10 },
  pressed: { opacity: 0.6 },
  kind: { color: colors.quiet, fontSize: 15, width: 112 },
  title: { color: colors.ink, flex: 1, fontSize: 17, fontWeight: '600' },
});
