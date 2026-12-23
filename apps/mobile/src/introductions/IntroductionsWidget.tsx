import { toBubbleError, type Introduction } from '@bubble/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Choice } from '@/ui/Choice';
import { Glass } from '@/ui/Glass';
import { Section } from '@/ui/Section';

/** People someone you know would like you to meet. Renders nothing when there are none. */
export function IntroductionsWidget({ introductions, onAnswered }: { introductions: Introduction[]; onAnswered(): Promise<void> | void }) {
  if (introductions.length === 0) return null;
  return (
    <Section title="Introductions" hint="You’ll only be connected if you both say yes.">
      <Glass>
        {introductions.map((introduction, index) => (
          <View key={introduction.id} style={index > 0 && styles.divider}>
            <IntroductionRow introduction={introduction} onAnswered={onAnswered} />
          </View>
        ))}
      </Glass>
    </Section>
  );
}

function IntroductionRow({ introduction, onAnswered }: { introduction: Introduction; onAnswered(): Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { person, introducedBy } = introduction;

  async function answer(accept: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      await api.respondToIntroduction(introduction.id, accept);
      await onAnswered();
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      // One that is no longer available should leave the list rather than keep failing.
      if (failure.code === 'not_found') await onAnswered();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <View style={styles.text}>
          <Text style={styles.title}>{person.displayName}</Text>
          <Text style={styles.copy}>Introduced by {introducedBy.displayName}</Text>
        </View>
        <View style={styles.choices}>
          <Choice label={`Decline introduction to ${person.displayName}`} glyph="✕" tone="no" disabled={busy} onPress={() => void answer(false)} />
          <Choice label={`Accept introduction to ${person.displayName}`} glyph="✓" tone="yes" disabled={busy} onPress={() => void answer(true)} />
        </View>
      </View>
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
  row: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  text: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15 },
  choices: { flexDirection: 'row', gap: 10 },
  error: { color: colors.danger, fontSize: 15 },
});
