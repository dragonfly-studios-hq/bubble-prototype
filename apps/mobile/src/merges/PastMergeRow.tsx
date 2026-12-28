import type { PastMerge } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDay } from '@/events/rules';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** A night this bubble spent merged with another, kept with the rest of its history. */
export function PastMergeRow({ merge, onPress }: { merge: PastMerge; onPress(): void }) {
  const line = `${formatDay(merge.night)}, ${merge.people} people`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`A night with ${merge.with}. ${line}. Open`} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text style={styles.title}>A night with {merge.with}</Text>
        <Icon name="chevron.right" size={13} color={colors.quiet} />
      </View>
      <Text style={styles.line}>{line}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 24, gap: 6, padding: 20 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  title: { color: colors.ink, flexShrink: 1, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  line: { color: colors.quiet, fontSize: 15 },
});
