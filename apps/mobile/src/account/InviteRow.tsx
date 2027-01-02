import type { ReceivedInvitation } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { api } from '@/lib/supabase';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { useAccount } from './AccountProvider';
import { acceptTarget } from './invitations';

/**
 * One invitation waiting. A tick joins, a cross declines, and tapping the row opens the whole invitation: what the bubble is
 * and who is in it.
 */
export function InviteRow({ invitation }: { invitation: ReceivedInvitation }) {
  const router = useRouter();
  const { linkToken, dismissLink, refresh } = useAccount();
  const { busy, problem, run } = useAction();
  const from = invitation.invitedBy ? `Invited by ${invitation.invitedBy}` : 'Invited you';

  const join = () =>
    void run(async () => {
      await api.acceptInvite(acceptTarget(invitation, linkToken));
      if (invitation.fromLink) await dismissLink();
      await refresh();
      router.push({ pathname: '/front/[id]', params: { id: invitation.bubble.id } });
    });

  const decline = () =>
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
    <View>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${invitation.bubbleName}. ${from}`}
          accessibilityHint="Shows the whole invitation"
          onPress={() => router.push({ pathname: '/invite-to/[invitationId]', params: { invitationId: invitation.id } })}
          style={({ pressed }) => [styles.open, pressed && styles.pressed]}>
          <SoapBubble bubble={invitation.bubble} size={48} />
          <View style={styles.text}>
            <Text numberOfLines={1} style={styles.title}>
              {invitation.bubbleName}
            </Text>
            <Text numberOfLines={1} style={styles.copy}>
              {from}
            </Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${invitation.bubbleName}`} disabled={busy} hitSlop={4} onPress={decline} style={[styles.answer, styles.no, busy && styles.pressed]}>
          <Icon name="xmark" size={16} color={colors.ink} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Join ${invitation.bubbleName}`} disabled={busy} hitSlop={4} onPress={join} style={[styles.answer, styles.yes, busy && styles.pressed]}>
          <Icon name="checkmark" size={18} color={colors.onBrand} />
        </Pressable>
      </View>
      {problem ? (
        <Text accessibilityRole="alert" style={styles.problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  open: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 14 },
  text: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15 },
  answer: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  no: { backgroundColor: 'rgba(127,127,140,0.22)' },
  yes: { backgroundColor: colors.brand },
  pressed: { opacity: 0.6 },
  problem: { color: colors.danger, fontSize: 14, paddingBottom: 10, paddingHorizontal: 16 },
});
