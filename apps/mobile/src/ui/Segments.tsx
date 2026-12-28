import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

type Props<T extends string> = {
  label: string;
  options: readonly { key: T; label: string; count?: number }[];
  value: T;
  onChange(key: T): void;
  role?: 'tab' | 'radio';
};

/** One choice out of a few, in a single rounded bar. */
export function Segments<T extends string>({ label, options, value, onChange, role = 'radio' }: Props<T>) {
  return (
    <View accessibilityLabel={label} accessibilityRole={role === 'tab' ? 'tablist' : 'radiogroup'} style={styles.bar}>
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole={role}
            accessibilityLabel={option.count ? `${option.label}, ${option.count} new` : option.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(option.key)}
            style={[styles.option, on && styles.on]}>
            <Text numberOfLines={1} style={[styles.label, on && styles.labelOn]}>
              {option.label}
            </Text>
            {option.count ? <Text style={[styles.count, on && styles.labelOn]}>{option.count > 99 ? '99+' : option.count}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', padding: 3 },
  option: { alignItems: 'center', borderRadius: 19, flex: 1, flexDirection: 'row', gap: 5, justifyContent: 'center', minHeight: 38, paddingHorizontal: 8 },
  on: { backgroundColor: colors.brand },
  label: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  labelOn: { color: colors.onBrand },
  count: { color: colors.quiet, fontSize: 13, fontWeight: '700' },
});
