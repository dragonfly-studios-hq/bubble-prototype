import type { ReactionKey, ReactionSummary } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { REACTIONS } from './rules';

type Props = { reactions: ReactionSummary[]; disabled?: boolean; onToggle(key: ReactionKey, on: boolean): void };

export function ReactionBar({ reactions, disabled, onToggle }: Props) {
  const lines = useLines();
  return (
    <View style={styles.row}>
      {REACTIONS.map(({ key, emoji, label }) => {
        const current = reactions.find((r) => r.reaction === key);
        const mine = current?.mine ?? false;
        const count = current?.count ?? 0;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={`${label}${count ? `, ${count}` : ''}${mine ? ', you reacted' : ''}`}
            accessibilityState={{ selected: mine, disabled: !!disabled }}
            disabled={disabled}
            hitSlop={4}
            onPress={() => onToggle(key, !mine)}
            style={[styles.chip, mine && [styles.mine, lines.chosen]]}>
            <Text style={styles.emoji}>{emoji}</Text>
            {count > 0 ? <Text style={[styles.count, mine && styles.mineCount]}>{count}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 9,
  },
  mine: { backgroundColor: colors.wash },
  emoji: { fontSize: 15 },
  count: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
  mineCount: { color: colors.brand },
});
