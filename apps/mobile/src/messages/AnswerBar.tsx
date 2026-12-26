import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** What the message being written answers, and a way to drop it. */
export function AnswerBar({ title, excerpt, dropLabel, onDrop }: { title: string; excerpt?: string; dropLabel: string; onDrop(): void }) {
  return (
    <View style={styles.bar}>
      <View style={styles.words}>
        <Text style={styles.title}>{title}</Text>
        {excerpt ? (
          <Text numberOfLines={1} style={styles.excerpt}>
            {excerpt}
          </Text>
        ) : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={dropLabel} hitSlop={10} onPress={onDrop}>
        <Icon name="xmark" size={14} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 14, flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  words: { flex: 1, gap: 1 },
  title: { color: colors.ink, fontSize: 14, fontWeight: '600', lineHeight: 19 },
  excerpt: { color: colors.quiet, fontSize: 14 },
});
