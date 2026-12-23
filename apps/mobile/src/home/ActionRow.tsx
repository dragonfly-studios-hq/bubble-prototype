import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import type { ActionLine } from './rules';

/** One thing that needs the member: what to do and which bubble it belongs to. */
export function ActionRow({ line, onPress }: { line: ActionLine; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[line.title, line.detail].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.dot} />
      <View style={styles.text}>
        <Text style={styles.title}>{line.title}</Text>
        {line.detail ? <Text style={styles.detail}>{line.detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 12, padding: 16 },
  pressed: { opacity: 0.7 },
  dot: { backgroundColor: colors.brand, borderRadius: 5, height: 10, width: 10 },
  text: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  detail: { color: colors.quiet, fontSize: 15 },
});
