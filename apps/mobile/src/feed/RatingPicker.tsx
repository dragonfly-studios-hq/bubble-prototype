import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { RATINGS, ratingLabel } from './rules';

type Props = { value: number; onChange(rating: number): void; disabled?: boolean };

/** Five stars to tap. The chosen star's meaning is written underneath, and each star says its own meaning too. */
export function RatingPicker({ value, onChange, disabled }: Props) {
  const current = RATINGS.find((r) => r.value === value);
  return (
    <View style={styles.wrap}>
      <View accessibilityLabel="Rating" accessibilityRole="radiogroup" style={styles.row}>
        {RATINGS.map((r) => (
          <Pressable
            key={r.value}
            accessibilityRole="radio"
            accessibilityLabel={`${r.value} ${r.value === 1 ? 'star' : 'stars'}, ${r.label}`}
            accessibilityState={{ selected: r.value === value, disabled: !!disabled }}
            disabled={disabled}
            hitSlop={4}
            onPress={() => onChange(r.value)}
            style={styles.star}>
            <Text style={[styles.glyph, r.value <= value ? styles.on : styles.off]}>{r.value <= value ? '★' : '☆'}</Text>
          </Pressable>
        ))}
      </View>
      {current ? (
        <Text style={styles.meaning}>
          <Text style={styles.label}>{ratingLabel(value)}</Text> · {current.meaning}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', gap: 4 },
  star: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
  glyph: { fontSize: 32 },
  on: { color: colors.brand },
  off: { color: colors.edge },
  meaning: { color: colors.quiet, fontSize: 15 },
  label: { color: colors.ink, fontWeight: '700' },
});
