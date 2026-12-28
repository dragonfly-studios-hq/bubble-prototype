import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { Icon } from './Icon';

type Props<T extends string> = {
  /** Read aloud as the name of the menu. */
  label: string;
  /** Shown in the pill before the choice, when the choice alone wouldn't say what it is. */
  caption?: string;
  icon: string;
  options: { key: T; label: string }[];
  value: T;
  onChange(key: T): void;
};

/** A pill showing the current choice that opens a short list of option bubbles. */
export function BubbleMenu<T extends string>({ label, caption, icon, options, value, onChange }: Props<T>) {
  const lines = useLines();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.key === value);
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((was) => !was)}
        style={styles.pill}>
        <Icon name={icon} size={16} color={colors.ink} />
        {caption ? <Text style={styles.caption}>{caption}</Text> : null}
        <Text style={styles.pillText}>{current?.label}</Text>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} size={12} color={colors.quiet} />
      </Pressable>
      {open ? (
        <View accessibilityLabel={label} accessibilityRole="menu" style={styles.list}>
          {options.map((option) => {
            const on = option.key === value;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="menuitem"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  onChange(option.key);
                  setOpen(false);
                }}
                style={[styles.option, on && [styles.optionOn, lines.chosen]]}>
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start', gap: 8 },
  pill: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  pillText: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  caption: { color: colors.quiet, fontSize: 14 },
  list: { alignItems: 'flex-start', gap: 6 },
  option: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, justifyContent: 'center', minHeight: 40, paddingHorizontal: 16 },
  optionOn: { backgroundColor: colors.wash },
  optionText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  optionTextOn: { color: colors.ink },
});
