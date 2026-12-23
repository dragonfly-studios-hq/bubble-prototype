import type { ReceivedInvitation } from '@bubble/shared';
import { schemas, toBubbleError } from '@bubble/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { acceptTarget } from '@/account/invitations';
import { api } from '@/lib/supabase';
import { colors, radius } from '@/theme';
import { Button } from '@/ui/Button';

/** One invitation with a tick and a cross. Declining opens an optional note for the host. */
export function InviteRow({ invitation }: { invitation: ReceivedInvitation }) {
  const { linkToken, refresh, dismissLink } = useAccount();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function resolve(action: 'accept' | 'decline') {
    setBusy(action);
    setProblem(null);
    try {
      if (action === 'accept') await api.acceptInvite(acceptTarget(invitation, linkToken));
      else await api.declineInvite(invitation.id, reason);
      if (invitation.fromLink) await dismissLink();
      await refresh();
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      // An invitation that is no longer valid should leave the list rather than keep failing.
      if (failure.code === 'invitation_unavailable') await refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.row}>
      <View style={styles.top}>
        <View style={styles.text}>
          <Text style={styles.title}>{invitation.bubbleName}</Text>
          <Text style={styles.copy}>{invitation.invitedBy ? `Invited by ${invitation.invitedBy}` : 'Invited you'}</Text>
        </View>
        {declining ? null : (
          <View style={styles.choices}>
            <Choice label={`Decline invitation to ${invitation.bubbleName}`} glyph="✕" tone="no" disabled={busy !== null} onPress={() => setDeclining(true)} />
            <Choice label={`Accept invitation to ${invitation.bubbleName}`} glyph="✓" tone="yes" disabled={busy !== null} onPress={() => resolve('accept')} />
          </View>
        )}
      </View>
      {declining ? (
        <View style={styles.reason}>
          <TextInput
            accessibilityLabel="Reason for declining"
            editable={busy === null}
            maxLength={schemas.declineReasonMax}
            multiline
            onChangeText={setReason}
            placeholder="Reason (optional). Only the host sees it."
            placeholderTextColor={colors.quiet}
            style={styles.input}
            value={reason}
          />
          <Text style={styles.count}>
            {reason.length}/{schemas.declineReasonMax}
          </Text>
          <View style={styles.confirm}>
            <View style={styles.grow}>
              <Button label="Back" variant="quiet" disabled={busy !== null} onPress={() => setDeclining(false)} />
            </View>
            <View style={styles.grow}>
              <Button label="Decline" variant="danger" busy={busy === 'decline'} disabled={busy !== null} onPress={() => resolve('decline')} />
            </View>
          </View>
        </View>
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

function Choice({ label, glyph, tone, disabled, onPress }: { label: string; glyph: string; tone: 'yes' | 'no'; disabled: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, tone === 'yes' ? styles.yes : styles.no, (pressed || disabled) && styles.dim]}>
      <Text style={[styles.glyph, tone === 'yes' && styles.glyphYes]}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  text: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15 },
  choices: { flexDirection: 'row', gap: 10 },
  choice: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  yes: { backgroundColor: colors.brand },
  no: { backgroundColor: 'rgba(130,118,138,0.16)' },
  dim: { opacity: 0.6 },
  glyph: { color: colors.quiet, fontSize: 18, fontWeight: '700' },
  glyphYes: { color: '#fff' },
  reason: { gap: 6 },
  input: {
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderColor: colors.edge,
    borderRadius: radius.control,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    minHeight: 72,
    padding: 12,
    textAlignVertical: 'top',
  },
  count: { alignSelf: 'flex-end', color: colors.quiet, fontSize: 13 },
  confirm: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  error: { color: colors.danger, fontSize: 15 },
});
