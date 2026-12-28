import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

export function Section({ title, hint, more, children }: { title: string; hint?: string; /** A quiet link beside the title. */ more?: { label: string; onPress(): void }; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {more ? (
          <Pressable accessibilityRole="button" hitSlop={10} onPress={more.onPress}>
            <Text style={styles.more}>{more.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  more: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
});
