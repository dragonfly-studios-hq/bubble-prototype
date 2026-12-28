import type { Question } from '@bubble/shared';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { inOneLine } from './rules';

/** One quiet line above the chat for today's question. */
export function TodayStrip({ question, onPress }: { question: Question; onPress(): void }) {
  const state = question.mine === null ? 'Answer' : question.answered === 1 ? '1 answer' : `${question.answered} answers`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Today’s question: ${inOneLine(question)} ${state}`} onPress={onPress} style={({ pressed }) => [styles.strip, pressed && styles.pressed]}>
      <Text numberOfLines={1} style={styles.prompt}>
        {inOneLine(question)}
      </Text>
      <Text style={[styles.state, question.mine === null && styles.waiting]}>{state}</Text>
      <Icon name="chevron.right" size={12} color={colors.quiet} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 44, paddingHorizontal: 18 },
  prompt: { color: colors.ink, flex: 1, fontSize: 15 },
  state: { color: colors.quiet, fontSize: 14 },
  waiting: { color: colors.ink, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
