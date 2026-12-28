import type { Nudge } from '@bubble/shared';
import { Redirect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AgentCard } from '@/agent/AgentCard';
import { useAgent, useAgentOn } from '@/agent/useAgent';
import { formatClock, formatDay, toDateString } from '@/events/rules';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';

const whenOf = (iso: string) => {
  const at = new Date(iso);
  return `${formatDay(toDateString(at))}, ${formatClock(at.toTimeString().slice(0, 5))}`;
};

/** Your own line to bubbled: ask for a reminder, and see the ones that are waiting. */
export default function Agent() {
  const on = useAgentOn();
  const agent = useAgent();
  const action = useAction();
  const [words, setWords] = useState('');
  const [nudges, setNudges] = useState<Nudge[]>([]);

  const load = useCallback(() => api.listNudges().then(setNudges).catch(() => undefined), []);
  useEffect(() => void load(), [load]);

  async function agree() {
    if (!(await agent.agree())) return;
    setWords('');
    await load();
  }

  if (!on) return <Redirect href="/inbox" />;
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
        <Field label="What do you need?" maxLength={500} multiline onChangeText={setWords} placeholder="Remind me to order the cake on Thursday" value={words} />
        {agent.step ? (
          <AgentCard step={agent.step} busy={agent.busy} onDismiss={agent.dismiss} onAgree={() => void agree()} />
        ) : (
          <Button label="Ask" busy={agent.busy} disabled={!words.trim()} onPress={() => void agent.ask(words.trim())} />
        )}
        {agent.problem ?? action.problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {agent.problem ?? action.problem}
          </Text>
        ) : null}
        {nudges.length > 0 ? (
          <Section title="Reminders">
            {nudges.map((nudge) => (
              <View key={nudge.id} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.words}>{nudge.words}</Text>
                  <Text style={styles.when}>{whenOf(nudge.at)}</Text>
                </View>
                <Button label="Remove" variant="quiet" disabled={action.busy} onPress={() => void action.run(async () => setNudges(await api.removeNudge(nudge.id)))} />
              </View>
            ))}
          </Section>
        ) : null}
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 20, padding: 20, paddingBottom: 40 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  words: { color: colors.ink, fontSize: 17 },
  when: { color: colors.quiet, fontSize: 14 },
  error: { color: colors.danger, fontSize: 15 },
});
