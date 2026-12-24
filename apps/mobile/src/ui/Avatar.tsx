import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

/** A person as a circle with their initial. Profile photos replace it later. Decorative: the row carries the name. */
export function Avatar({ initial, size = 44 }: { initial: string; size?: number }) {
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.circle, { borderRadius: size / 2, height: size, width: size }]}>
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', backgroundColor: '#e6dcf6', justifyContent: 'center' },
  initial: { color: colors.brand, fontWeight: '600' },
});
