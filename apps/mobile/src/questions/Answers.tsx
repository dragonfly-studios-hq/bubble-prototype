import type { Question } from '@bubble/shared';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { tally } from './rules';

/** What everyone said, as bars with their names. */
export function Answers({ question, userId, card }: { question: Question; userId: string; /** On a candy card, not the page. */ card?: boolean }) {
  return (
    <View style={styles.rows}>
      {tally(question, userId).map((row) => (
        <View
          key={row.key}
          accessible
          accessibilityLabel={`${row.label}: ${row.names.length === 0 ? 'nobody' : row.names.join(', ')}`}
          style={[styles.row, styles.rowFill]}>
          <View style={[styles.bar, styles.barFill, { width: `${Math.round(row.share * 100)}%` }]} />
          <Text numberOfLines={1} style={[styles.label, card && { color: colors.paperInk }]}>
            {row.label}
          </Text>
          <Text numberOfLines={1} style={[styles.names, card && { color: colors.onPaper }]}>
            {row.names.join(', ')}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: 6 },
  row: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 12, minHeight: 44, overflow: 'hidden', paddingHorizontal: 14 },
  rowFill: { backgroundColor: 'rgba(125,112,138,0.16)' },
  bar: { bottom: 0, left: 0, position: 'absolute', top: 0 },
  barFill: { backgroundColor: 'rgba(125,112,138,0.32)' },
  label: { color: colors.ink, flexShrink: 1, fontSize: 16, fontWeight: '600' },
  names: { color: colors.quiet, flex: 1, fontSize: 14, minWidth: 60, textAlign: 'right' },
});
