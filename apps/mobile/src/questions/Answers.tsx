import type { Question } from '@bubble/shared';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { tally } from './rules';

/** What everyone said, as bars with their names. `night` is for use over a cover. */
export function Answers({ question, userId, night }: { question: Question; userId: string; night?: boolean }) {
  return (
    <View style={styles.rows}>
      {tally(question, userId).map((row) => (
        <View
          key={row.key}
          accessible
          accessibilityLabel={`${row.label}: ${row.names.length === 0 ? 'nobody' : row.names.join(', ')}`}
          style={[styles.row, night ? styles.rowNight : styles.rowPage]}>
          <View style={[styles.bar, night ? styles.barNight : styles.barPage, { width: `${Math.round(row.share * 100)}%` }]} />
          <Text numberOfLines={1} style={[styles.label, night && styles.onNight]}>
            {row.label}
          </Text>
          <Text numberOfLines={1} style={[styles.names, night && styles.namesNight]}>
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
  rowNight: { backgroundColor: 'rgba(255,255,255,0.12)' },
  rowPage: { backgroundColor: 'rgba(125,112,138,0.10)' },
  bar: { bottom: 0, left: 0, position: 'absolute', top: 0 },
  barNight: { backgroundColor: 'rgba(255,255,255,0.24)' },
  barPage: { backgroundColor: 'rgba(125,112,138,0.24)' },
  label: { color: colors.ink, flexShrink: 1, fontSize: 16, fontWeight: '600' },
  onNight: { color: '#ffffff' },
  names: { color: colors.quiet, flex: 1, fontSize: 14, minWidth: 60, textAlign: 'right' },
  namesNight: { color: 'rgba(255,255,255,0.88)' },
});
