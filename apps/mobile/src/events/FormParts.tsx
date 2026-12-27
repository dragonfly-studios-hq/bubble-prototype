import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { InfoButton } from '@/ui/InfoButton';

/** A titled part of the plan form, with an optional (i) for anything not obvious. */
export function Section({ icon, title, info, children }: { icon: string; title: string; info?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Icon name={icon} size={18} color={colors.ink} />
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </Text>
        {info ? <InfoButton title={title} message={info} /> : null}
      </View>
      {children}
    </View>
  );
}

export const Divider = () => <View style={styles.divider} />;

/** The "+" row that opens a sheet to add another. */
export function AddRow({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.add}>
      <Icon name="plus.circle.fill" size={22} color={colors.ink} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

export const formStyles = StyleSheet.create({
  rowText: { color: colors.ink, flex: 1, fontSize: 16 },
});

const styles = StyleSheet.create({
  section: { gap: 10 },
  sectionHead: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  divider: { backgroundColor: colors.edge, height: StyleSheet.hairlineWidth },
  add: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44, paddingHorizontal: 4 },
  addText: { color: colors.ink, fontSize: 16, fontWeight: '600' },
});
