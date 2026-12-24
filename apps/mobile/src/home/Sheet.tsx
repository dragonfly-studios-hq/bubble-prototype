import { Children, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Divider } from '@/ui/Divider';

/** The white surface under the intro card. Its sections run on into each other, split only by a hairline. */
export function Sheet({ children }: { children: ReactNode }) {
  const blocks = Children.toArray(children);
  return (
    <View style={styles.sheet}>
      {blocks.map((block, index) => (
        <View key={index}>
          {index > 0 ? (
            <View style={styles.rule}>
              <Divider />
            </View>
          ) : null}
          {block}
        </View>
      ))}
    </View>
  );
}

/** A heading and its rows. Rows bring their own side padding, so they line up with the heading. */
export function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    flexGrow: 1,
    marginTop: 32,
    paddingBottom: 120,
    paddingTop: 8,
  },
  rule: { paddingHorizontal: 16 },
  block: { gap: 4, paddingVertical: 18 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  hint: { color: colors.brand, fontSize: 14, fontWeight: '600' },
});
