import type { Bubble } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AnyBubble } from '@/looks/AnyBubble';
import { colors } from '@/theme';
import type { ActionLine } from './rules';

/** One thing that needs the member: what to do and which bubble it belongs to. */
export function ActionRow({ line, bubble, onPress }: { line: ActionLine; bubble?: Bubble; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[line.title, line.detail].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {bubble ? <AnyBubble bubble={bubble} size={38} /> : null}
      <View style={styles.text}>
        <Text style={styles.title}>{line.title}</Text>
        {line.detail ? <Text style={styles.detail}>{line.detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  pressed: { opacity: 0.7 },
  text: { flex: 1, gap: 1 },
  title: { color: colors.ink, fontSize: 16, fontWeight: '500' },
  detail: { color: colors.quiet, fontSize: 14 },
});
