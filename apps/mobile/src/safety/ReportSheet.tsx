import type { ReportReason, ReportTarget } from '@bubble/shared';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useLines } from '@/ui/useLines';
import { receivedCopy, REASONS, reportKind } from './rules';

type Props = { target: ReportTarget | null; onClose(): void };

/** Asks why, sends the report, and says who will and won't see it. Renders nothing without a target. */
export function ReportSheet({ target, onClose }: Props) {
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={target !== null} onRequestClose={onClose}>
      {target ? <Form target={target} onClose={onClose} /> : null}
    </Modal>
  );
}

function Form({ target, onClose }: { target: ReportTarget; onClose(): void }) {
  const lines = useLines();
  const kind = reportKind(target);
  const action = useAction();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!reason) return;
    const ok = await action.run(async () => {
      await api.report(target, reason, detail);
    });
    if (ok) setSent(true);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {sent ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              Thanks for telling us
            </Text>
            <Text style={styles.copy}>{receivedCopy(kind)}</Text>
            <Button label="Done" onPress={onClose} />
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              Report this {kind}
            </Text>
            <Text style={styles.copy}>What’s wrong with it?</Text>
            <View accessibilityRole="radiogroup" style={styles.reasons}>
              {REASONS.map((item) => {
                const selected = reason === item.key;
                return (
                  <Pressable
                    key={item.key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => setReason(item.key)}
                    style={[styles.reason, selected && [styles.selected, lines.chosen]]}>
                    <Text style={[styles.reasonLabel, selected && styles.selectedLabel]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Field label="Anything else we should know? (optional)" maxLength={500} multiline onChangeText={setDetail} value={detail} />
            {action.problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {action.problem}
              </Text>
            ) : null}
            <Button label="Send report" busy={action.busy} disabled={!reason} onPress={() => void submit()} />
            <Button label="Cancel" variant="quiet" onPress={onClose} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { gap: 16, padding: 24 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  reasons: { gap: 8 },
  reason: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, minHeight: 52, justifyContent: 'center', paddingHorizontal: 16 },
  selected: { backgroundColor: colors.wash },
  reasonLabel: { color: colors.ink, fontSize: 17 },
  selectedLabel: { color: colors.brand, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 15 },
});
