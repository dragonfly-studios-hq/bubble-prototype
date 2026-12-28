import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';

/** A button that sits inside a row. `name` is what VoiceOver says when the label needs its surroundings. */
export function SmallButton({ label, name, quiet, disabled, onPress }: { label: string; name?: string; quiet?: boolean; disabled?: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.button, quiet && styles.quiet, (pressed || disabled) && styles.dim]}>
      <Text style={[styles.text, quiet && styles.quietText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: colors.brand, borderRadius: 18, justifyContent: 'center', minHeight: 36, paddingHorizontal: 14 },
  quiet: { backgroundColor: colors.wash },
  text: { color: colors.onBrand, fontSize: 15, fontWeight: '600' },
  quietText: { color: colors.ink },
  dim: { opacity: 0.6 },
});
