import { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { enablePush, pushStatus, type PushStatus } from './push';

/** Lets the person turn on phone alerts. Asking for permission happens only when they tap. */
export function PushCard() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => setStatus(await pushStatus()), []);
  useEffect(() => {
    let current = true;
    void pushStatus().then((next) => current && setStatus(next));
    return () => {
      current = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    setProblem(null);
    const result = await enablePush();
    if (result.status === 'unavailable') setProblem(result.reason);
    await load();
    setBusy(false);
  }

  if (status === null || status === 'unavailable') return problem ? <Text style={styles.error}>{problem}</Text> : null;
  if (status === 'granted') return <Text style={styles.copy}>Alerts are on. They only say that something new is waiting.</Text>;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Get alerts on this phone</Text>
      <Text style={styles.copy}>
        {status === 'denied'
          ? 'Alerts are turned off for bubbled. You can turn them on in Settings.'
          : 'Hear about replies, messages, invitations and get-togethers. Alerts never include names or what was said.'}
      </Text>
      {status === 'denied' ? (
        <Button label="Open Settings" variant="quiet" onPress={() => void Linking.openSettings()} />
      ) : (
        <Button label="Turn on alerts" busy={busy} onPress={() => void turnOn()} />
      )}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 8, padding: 16 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 15 },
});
