import type { DmThread } from '@bubble/shared';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

/** How two people came to be talking. It stays at the start of their conversation; whoever introduced them can't see the rest. */
export function IntroCard({ introduction, name }: { introduction: NonNullable<DmThread['introduction']>; name: string }) {
  const by = introduction.by.displayName;
  return (
    <View accessible style={styles.card}>
      <Text style={styles.title}>Meet {name}</Text>
      {introduction.why ? <Text style={styles.why}>“{introduction.why}”</Text> : null}
      <Text style={styles.by}>
        {by} introduced you, and left you two to it.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', gap: 8, marginBottom: 12, paddingHorizontal: 20, paddingVertical: 28 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  why: { color: colors.ink, fontSize: 19, lineHeight: 26, textAlign: 'center' },
  by: { color: colors.quiet, fontSize: 15, textAlign: 'center' },
});
