import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';

type Props = { label: string; onPress(): void; busy?: boolean; disabled?: boolean; variant?: 'primary' | 'quiet' | 'danger' };

export function Button({ label, onPress, busy, disabled, variant = 'primary' }: Props) {
  const primary = variant === 'primary';
  const inactive = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.base, primary ? styles.primary : styles.quiet, (pressed || inactive) && styles.dim]}>
      {busy ? (
        <ActivityIndicator color={primary ? '#fff' : colors.brand} />
      ) : (
        <Text style={[styles.label, !primary && styles.quietLabel, variant === 'danger' && styles.dangerLabel]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', borderRadius: 14, justifyContent: 'center', minHeight: 52, paddingHorizontal: 20 },
  primary: { backgroundColor: colors.brand },
  quiet: { backgroundColor: 'transparent' },
  dim: { opacity: 0.6 },
  label: { color: '#fff', fontSize: 17, fontWeight: '600' },
  quietLabel: { color: colors.brand },
  dangerLabel: { color: '#b3261e' },
});
