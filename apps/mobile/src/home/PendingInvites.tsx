import type { ReceivedInvitation } from '@bubble/shared';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { acceptTarget, invitationCount } from '@/account/invitations';
import { Glass } from '@/front/Glass';
import { api } from '@/lib/supabase';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { useAction } from '@/ui/useAction';

/** Invitations still waiting, including the ones skipped on the cards. Each can be joined or declined right here. */
export function PendingInvites({ invitations, onJoined }: { invitations: ReceivedInvitation[]; onJoined(bubbleId: string): void }) {
  const { linkToken, dismissLink, refresh } = useAccount();
  const { busy, problem, run } = useAction();
  if (invitations.length === 0) return null;

  const join = (invitation: ReceivedInvitation) =>
    void run(async () => {
      await api.acceptInvite(acceptTarget(invitation, linkToken));
      if (invitation.fromLink) await dismissLink();
      await refresh();
      onJoined(invitation.bubble.id);
    });

  const decline = (invitation: ReceivedInvitation) =>
    Alert.alert(`Decline ${invitation.bubbleName}?`, invitation.invitedBy ? `${invitation.invitedBy} will be able to see that you said no.` : undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Decline',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await api.declineInvite(invitation.id);
            await refresh();
          }),
      },
    ]);

  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={styles.heading}>
        Pending invites
        <Text style={styles.count}>{`  ${invitationCount(invitations.length)}`}</Text>
      </Text>
      {invitations.map((invitation) => (
        <Glass key={invitation.id} style={styles.card}>
          <View style={styles.row}>
            <SoapBubble bubble={{ id: invitation.bubble.id, look: invitation.bubble.look }} size={48} />
            <View style={styles.words}>
              <Text numberOfLines={1} style={styles.title}>
                {invitation.bubbleName}
              </Text>
              <Text numberOfLines={1} style={styles.meta}>
                {invitation.invitedBy ? `Invited by ${invitation.invitedBy}` : 'Invited you'}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${invitation.bubbleName}`} disabled={busy} hitSlop={8} onPress={() => decline(invitation)} style={styles.decline}>
              <Text style={styles.declineText}>Decline</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Join ${invitation.bubbleName}`} disabled={busy} onPress={() => join(invitation)} style={({ pressed }) => [styles.join, (pressed || busy) && styles.dim]}>
              <Text style={styles.joinText}>Join</Text>
            </Pressable>
          </View>
        </Glass>
      ))}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, paddingHorizontal: 16 },
  heading: { color: colors.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  count: { color: colors.quiet, fontSize: 15, fontWeight: '600', letterSpacing: 0 },
  card: { borderRadius: 28 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 10, padding: 12 },
  words: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  meta: { color: colors.quiet, fontSize: 14 },
  decline: { justifyContent: 'center', minHeight: 36, paddingHorizontal: 6 },
  declineText: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
  join: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 18, height: 36, justifyContent: 'center', paddingHorizontal: 18 },
  joinText: { color: colors.onBrand, fontSize: 15, fontWeight: '800' },
  dim: { opacity: 0.6 },
  problem: { color: colors.danger, fontSize: 14 },
});
