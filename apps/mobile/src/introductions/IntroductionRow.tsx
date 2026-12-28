import { toBubbleError, type Introduction } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { ReportMore } from '@/safety/ReportMore';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { SmallButton } from '@/ui/SmallButton';

/** One introduction: who, why, and whose idea it was. The second yes goes straight to the conversation. */
export function IntroductionRow({ introduction, onAnswered }: { introduction: Introduction; onAnswered(): Promise<void> | void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { person, introducedBy, why } = introduction;

  async function answer(accept: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const result = await api.respondToIntroduction(introduction.id, accept);
      if (result.connected) router.push({ pathname: '/messages/[userId]', params: { userId: person.userId } });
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
      <Avatar initial={person.displayName.slice(0, 1).toUpperCase()} seed={person.userId} size={52} />
      <View style={styles.text}>
        <View style={styles.over}>
          <Text style={[styles.copy, styles.fill]}>{introducedBy.displayName} thinks you should meet</Text>
          {why ? <ReportMore target={{ words: 'introduction', id: introduction.id }} name={`${introducedBy.displayName}’s introduction`} /> : null}
        </View>
        <Text style={styles.title}>{person.displayName}</Text>
        {why ? <Text style={styles.why}>“{why}”</Text> : null}
        <View style={styles.choices}>
          <SmallButton label="Say yes" name={`Accept introduction to ${person.displayName}`} disabled={busy} onPress={() => void answer(true)} />
          <SmallButton label="No thanks" name={`Decline introduction to ${person.displayName}`} quiet disabled={busy} onPress={() => void answer(false)} />
        </View>
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  text: { flex: 1, gap: 3 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  over: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  fill: { flex: 1 },
  copy: { color: colors.quiet, fontSize: 15 },
  why: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  choices: { flexDirection: 'row', gap: 8, paddingTop: 8 },
  error: { color: colors.danger, fontSize: 15 },
});
