import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';

/** A round tick or cross button. */
export function Choice({ label, glyph, tone, disabled, onPress }: { label: string; glyph: string; tone: 'yes' | 'no'; disabled: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, tone === 'yes' ? styles.yes : styles.no, (pressed || disabled) && styles.dim]}>
      <Text style={[styles.glyph, tone === 'yes' && styles.glyphYes]}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  yes: { backgroundColor: colors.brand },
  no: { backgroundColor: 'rgba(130,118,138,0.16)' },
  dim: { opacity: 0.6 },
  glyph: { color: colors.quiet, fontSize: 18, fontWeight: '700' },
  glyphYes: { color: '#fff' },
});
