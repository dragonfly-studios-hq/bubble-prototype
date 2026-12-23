import type { Bubble } from '@bubble/shared';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { leaveAction, orderMembers, successorCandidates } from '@/bubbles/rules';
import type { Act } from '@/bubbles/InvitePanels';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

type Props = { bubble: Bubble; userId: string; busy: boolean; act: Act };

export function LeavePanel({ bubble, userId, busy, act }: Props) {
  const [choosing, setChoosing] = useState(false);
  const action = leaveAction(bubble, userId);
  const isAdmin = bubble.role === 'admin';

  function confirmLeave(successorId?: string) {
    Alert.alert(`Leave ${bubble.name}?`, 'You will lose access to its history. You can only rejoin if someone invites you again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => act(() => api.leaveBubble(bubble.id, successorId)) },
    ]);
  }

  function confirmClose() {
    Alert.alert(`Close ${bubble.name}?`, 'Everyone loses access and pending invitations are cancelled. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close bubble', style: 'destructive', onPress: () => act(() => api.closeBubble(bubble.id)) },
    ]);
  }

  return (
    <View style={styles.stack}>
      {action === 'leave' ? <Button label="Leave bubble" variant="danger" disabled={busy} onPress={() => confirmLeave()} /> : null}

      {action === 'hand-over' ? (
        choosing ? (
          <View style={styles.card}>
            <Text accessibilityRole="header" style={styles.title}>
              Who takes over as admin?
            </Text>
            <Text style={styles.copy}>You’re the only admin, so pick someone to take over before you leave.</Text>
            {orderMembers(successorCandidates(bubble, userId)).map((member) => (
              <Button
                key={member.userId}
                label={member.displayName}
                variant="quiet"
                disabled={busy}
                onPress={() => confirmLeave(member.userId)}
              />
            ))}
            <Button label="Cancel" variant="quiet" onPress={() => setChoosing(false)} />
          </View>
        ) : (
          <Button label="Leave bubble" variant="danger" disabled={busy} onPress={() => setChoosing(true)} />
        )
      ) : null}

      {action === 'close' ? (
        <Text style={styles.copy}>You’re the only member, so closing the bubble is the way to leave it.</Text>
      ) : null}

      {isAdmin ? <Button label="Close bubble" variant="danger" disabled={busy} onPress={confirmClose} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 4 },
  card: { backgroundColor: colors.wash, borderRadius: 16, gap: 4, padding: 16 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
});
