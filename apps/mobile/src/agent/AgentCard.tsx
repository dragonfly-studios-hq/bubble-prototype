import type { AgentStep, EventDetail } from '@bubble/shared';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Card } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { describeStep } from './useAgent';

type Props = { step: AgentStep; event?: EventDetail; busy: boolean; onAgree(): void; onDismiss(): void };

/** What the agent would do. Nothing happens until the person taps Do it. */
export function AgentCard({ step, event, busy, onAgree, onDismiss }: Props) {
  return (
    <Card style={styles.card}>
      <Text accessibilityLiveRegion="polite" style={styles.words}>
        {describeStep(step, event)}
      </Text>
      <View style={styles.row}>
        {step.kind === 'say' ? null : <Button label="Do it" busy={busy} onPress={onAgree} />}
        <Button label={step.kind === 'say' ? 'Okay' : 'Never mind'} variant="quiet" disabled={busy} onPress={onDismiss} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 16 },
  words: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
});
