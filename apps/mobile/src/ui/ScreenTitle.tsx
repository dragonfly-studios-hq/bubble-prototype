import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

/** The large title at the top of a tab, with one optional control on the right. */
export function ScreenTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52 },
  title: { color: colors.ink, fontSize: 34, fontWeight: '700', letterSpacing: 0.2 },
});
