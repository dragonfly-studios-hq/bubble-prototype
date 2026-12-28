import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { RATINGS, ratingLabel } from '@/feed/rules';
import type { Theme } from '@/looks/looks';
import { colors } from '@/theme';

const THUMB = 28;

/** How much you'd recommend it, from Skip it to Love it. It says nothing until it is moved. */
export function RatingSlider({ value, onChange, theme }: { value: number | null; onChange(value: number | null): void; theme: Theme }) {
  const [width, setWidth] = useState(0);
  const steps = RATINGS.length - 1;
  const slide = ({ nativeEvent }: GestureResponderEvent) => {
    if (width <= THUMB) return;
    const at = (nativeEvent.locationX - THUMB / 2) / (width - THUMB);
    const next = 1 + Math.round(Math.min(1, Math.max(0, at)) * steps);
    if (next !== value) onChange(next);
  };
  const left = value === null ? 0 : ((value - 1) / steps) * (width - THUMB);
  return (
    <View style={styles.wrap}>
      <View style={styles.words}>
        <Text style={styles.ask}>{value === null ? 'Would you recommend it?' : ratingLabel(value)}</Text>
        {value === null ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear your rating" hitSlop={12} onPress={() => onChange(null)}>
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        )}
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Would you recommend it?"
        accessibilityValue={{ text: value === null ? 'Not rated' : ratingLabel(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          const step = nativeEvent.actionName === 'increment' ? 1 : -1;
          onChange(value === null ? 3 : Math.min(5, Math.max(1, value + step)));
        }}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={slide}
        onResponderMove={slide}
        style={styles.touch}>
        {/* Touches are measured against the whole strip, so nothing in it may take them. */}
        <View pointerEvents="none" style={styles.track}>
          {value === null ? null : <View style={[styles.fill, { backgroundColor: theme.mine, width: left + THUMB / 2 }]} />}
        </View>
        <View pointerEvents="none" style={[styles.thumb, { left }, value === null ? styles.idle : { backgroundColor: theme.mine }]} />
      </View>
      <View style={styles.words}>
        <Text style={styles.end}>{RATINGS[0]!.label}</Text>
        <Text style={styles.end}>{RATINGS[steps]!.label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  words: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 22 },
  ask: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  clear: { color: colors.quiet, fontSize: 14 },
  end: { color: colors.quiet, fontSize: 13 },
  touch: { height: 44, justifyContent: 'center' },
  track: { backgroundColor: colors.wash, borderRadius: 3, height: 6, overflow: 'hidden' },
  fill: { height: 6 },
  thumb: { borderRadius: THUMB / 2, height: THUMB, position: 'absolute', top: 8, width: THUMB },
  idle: { backgroundColor: colors.card, borderColor: colors.edge, borderWidth: 1 },
});
