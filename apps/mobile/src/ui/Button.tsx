import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';

type Props = { label: string; onPress(): void; busy?: boolean; disabled?: boolean; variant?: 'primary' | 'soft' | 'quiet' | 'plain' | 'danger' };

export function Button({ label, onPress, busy, disabled, variant = 'primary' }: Props) {
  const primary = variant === 'primary';
  const inactive = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.base, primary ? styles.primary : variant === 'soft' ? styles.soft : styles.quiet, (pressed || inactive) && styles.dim]}>
      {busy ? (
        <ActivityIndicator color={primary ? colors.onBrand : colors.brand} />
      ) : (
        <Text style={[styles.label, !primary && styles.quietLabel, variant === 'plain' && styles.plainLabel, variant === 'danger' && styles.dangerLabel]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', borderRadius: 26, justifyContent: 'center', minHeight: 52, paddingHorizontal: 20 },
  primary: { backgroundColor: colors.brand },
  soft: { backgroundColor: colors.wash },
  quiet: { backgroundColor: 'transparent' },
  dim: { opacity: 0.6 },
  label: { color: colors.onBrand, fontSize: 17, fontWeight: '600' },
  quietLabel: { color: colors.brand },
  plainLabel: { color: colors.ink },
  dangerLabel: { color: colors.danger },
});
