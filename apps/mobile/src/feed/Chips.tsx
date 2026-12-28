import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';

type Props<T extends string> = {
  /** Read aloud as the name of the group. */
  label: string;
  options: { key: T; label: string }[];
  value: T | null;
  onChange(key: T): void;
  disabled?: boolean;
};

/** A wrapping row of single-choice chips. */
export function Chips<T extends string>({ label, options, value, onChange, disabled }: Props<T>) {
  const lines = useLines();
  return (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.row}>
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: on, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(option.key)}
            style={[styles.chip, on && [styles.chipOn, lines.chosen], disabled && styles.dim]}>
            <Text style={[styles.label, on && styles.labelOn]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, justifyContent: 'center', minHeight: 40, paddingHorizontal: 14 },
  chipOn: { backgroundColor: colors.wash },
  dim: { opacity: 0.6 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  labelOn: { color: colors.brand },
});
