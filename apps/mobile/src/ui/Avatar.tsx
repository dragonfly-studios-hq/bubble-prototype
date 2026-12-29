import { StyleSheet, Text, View } from 'react-native';

import { steady } from '@/looks/looks';
import { colors } from '@/theme';

export const SHADES = ['#8e4d78', '#2f5fa8', '#1d7a74', '#a23a4c', '#6a5a9c', '#54783f', '#8a6a2c'];

/** A person as a circle with their initial. Profile photos replace it later. `seed` (their id) gives them a colour of their own. Decorative: the row carries the name. */
export function Avatar({ initial, size = 44, seed }: { initial: string; size?: number; seed?: string }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.circle, { borderRadius: size / 2, height: size, width: size }, seed ? { backgroundColor: SHADES[steady(seed) % SHADES.length] } : null]}>
      <Text style={[styles.initial, seed ? styles.onShade : null, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', backgroundColor: colors.wash, justifyContent: 'center' },
  onShade: { color: '#ffffff' },
  initial: { color: colors.ink, fontWeight: '600' },
});
