import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** One place inside a bubble, on its info page. */
export function InfoRow({ icon, label, onPress }: { icon: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Icon name={icon} size={20} color={colors.ink} />
      <Text style={styles.label}>{label}</Text>
      <Icon name="chevron.right" size={14} color={colors.quiet} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 56 },
  label: { color: colors.ink, flex: 1, fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
