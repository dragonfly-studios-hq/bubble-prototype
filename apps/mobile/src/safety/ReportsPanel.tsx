import type { Report } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { formatWhen } from '@/feed/rules';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';
import { reasonLabel, reportedThing, reportHeadline } from './rules';

/** What members have reported in this bubble, for its admins. Shows nothing when there is nothing to review. */
export function ReportsPanel({ bubbleId }: { bubbleId: string }) {
  const router = useRouter();
  const action = useAction();
  const [reports, setReports] = useState<Report[]>([]);

  const reload = useCallback(async () => {
    try {
      setReports(await api.listReports(bubbleId));
    } catch {
      // Keep what is shown; the next signal or pull retries.
    }
  }, [bubbleId]);

  useEffect(() => {
    let live = true;
    api
      .listReports(bubbleId)
      .then((next) => live && setReports(next))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bubbleId]);
  useLive(['members'], () => void reload(), bubbleId);

  const resolve = (report: Report, choice: 'remove' | 'dismiss') =>
    action.run(
      async () => {
        await api.resolveReport(report.id, choice);
        await reload();
      },
      () => void reload(),
    );

  function confirmRemove(report: Report) {
    Alert.alert(`Remove this ${reportedThing(report)}?`, 'It’s deleted for everyone, and every report about it is closed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void resolve(report, 'remove') },
    ]);
  }

  if (reports.length === 0) return null;
  return (
    <Section title={`Reported content (${reports.length})`} hint="Members can report anything someone writes here. You can’t see who reported.">
      {reports.map((report) => (
        <View key={report.id} style={styles.card}>
          <Text style={styles.head}>{reportHeadline(report)}</Text>
          <Text style={styles.meta}>
            {reasonLabel(report.reason)} · {formatWhen(report.createdAt)}
          </Text>
          <Text style={styles.excerpt}>{report.excerpt ?? 'No text'}</Text>
          {report.detail ? <Text style={styles.detail}>“{report.detail}”</Text> : null}
          <View style={styles.actions}>
            <Button label="Remove" variant="danger" disabled={action.busy} onPress={() => confirmRemove(report)} />
            <Button label="Keep" variant="quiet" disabled={action.busy} onPress={() => void resolve(report, 'dismiss')} />
            {report.eventId ? (
              <Button
                label="Open"
                variant="quiet"
                onPress={() => router.push({ pathname: '/event/[eventId]', params: { eventId: report.eventId! } })}
              />
            ) : null}
            {report.postId ? (
              <Button
                label="Open"
                variant="quiet"
                onPress={() => router.push({ pathname: '/post/[postId]', params: { postId: report.postId! } })}
              />
            ) : null}
          </View>
        </View>
      ))}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, gap: 6, padding: 14 },
  head: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.quiet, fontSize: 13 },
  excerpt: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  detail: { color: colors.quiet, fontSize: 14, fontStyle: 'italic' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  error: { color: colors.danger, fontSize: 15 },
});
