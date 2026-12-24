import { Pressable, StyleSheet, Text } from 'react-native';

/** A tick or cross answer, drawn as an emoji. */
export function Choice({ label, glyph, disabled, onPress }: { label: string; glyph: string; disabled: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, (pressed || disabled) && styles.dim]}>
      <Text style={styles.glyph}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  dim: { opacity: 0.5 },
  glyph: { fontSize: 28 },
});
