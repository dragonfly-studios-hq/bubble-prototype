import type { ReceivedInvitation } from '@bubble/shared';
import { toBubbleError } from '@bubble/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { acceptTarget } from '@/account/invitations';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

export function InvitationCard({ invitation }: { invitation: ReceivedInvitation }) {
  const { linkToken, refresh, dismissLink } = useAccount();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function resolve(action: 'accept' | 'decline') {
    setBusy(action);
    setProblem(null);
    try {
      if (action === 'accept') await api.acceptInvite(acceptTarget(invitation, linkToken));
      else await api.declineInvite(invitation.id);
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
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Invitation to {invitation.bubbleName}
      </Text>
      {invitation.invitedBy ? <Text style={styles.copy}>From {invitation.invitedBy}</Text> : null}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <View style={styles.action}>
          <Button label="Accept" busy={busy === 'accept'} disabled={busy !== null} onPress={() => resolve('accept')} />
        </View>
        <View style={styles.action}>
          <Button
            label="Decline"
            variant="quiet"
            busy={busy === 'decline'}
            disabled={busy !== null}
            onPress={() => resolve('decline')}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.wash, borderRadius: 16, gap: 6, padding: 16 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 16 },
  error: { color: '#b3261e', fontSize: 15 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  action: { flex: 1 },
});
