import type { Bubble, EventSummary } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { answerWord, inViewerZone } from '@/home/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { whenSoon } from '@/plans/rules';
import { colors } from '@/theme';

/** A plan after the next one: what, when, whose, and where you stand. */
export function PlanLine({ event, bubble, onPress }: { event: EventSummary; bubble: Bubble; onPress(): void }) {
  const when = whenSoon(inViewerZone(event));
  const answer = answerWord(event);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[event.title, when, bubble.name, answer].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <AnyBubble bubble={bubble} size={38} />
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.title}>
          {event.title}
        </Text>
        <Text numberOfLines={1} style={styles.when}>
          {when}
        </Text>
      </View>
      {answer ? <Text style={styles.answer}>{answer}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  pressed: { opacity: 0.6 },
  words: { flex: 1, gap: 1 },
  title: { color: colors.ink, fontSize: 16, fontWeight: '500' },
  when: { color: colors.quiet, fontSize: 14 },
  answer: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
});
