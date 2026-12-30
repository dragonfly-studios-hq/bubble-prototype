import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { repliesLine } from './rules';

type Props = { count: number; onPress(): void };

/** The way into a card's thread, inside the card: how many replies it has, or an invitation to be first. */
export function ThreadChip({ count, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${repliesLine(count)}. Open the thread` : 'Reply in a thread'}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
      <Icon name="bubble.left" size={15} color={colors.quiet} />
      <Text style={styles.text}>{count > 0 ? repliesLine(count) : 'Reply'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 6, minHeight: 34, paddingHorizontal: 8 },
  text: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
