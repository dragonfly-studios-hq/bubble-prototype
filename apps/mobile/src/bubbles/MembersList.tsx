import type { Bubble, BubbleMember, Role } from '@bubble/shared';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { canDemote, canPromote, orderMembers } from '@/bubbles/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

type Props = {
  bubble: Bubble;
  userId: string;
  busy: boolean;
  onSetRole(member: BubbleMember, role: Role): void;
  onRemove(member: BubbleMember): void;
  /** Opens a direct conversation with another member. */
  onMessage?(member: BubbleMember): void;
};

export function MembersList({ bubble, userId, busy, onSetRole, onRemove, onMessage }: Props) {
  const isAdmin = bubble.role === 'admin';

  function confirmRemove(member: BubbleMember) {
    Alert.alert(`Remove ${member.displayName}?`, 'They will lose access to this bubble’s history. Their other bubbles are not affected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => onRemove(member) },
    ]);
  }

  return (
    <View style={styles.list}>
      {orderMembers(bubble.members).map((member) => {
        const isSelf = member.userId === userId;
        const manageable = isAdmin && !isSelf;
        return (
          <View key={member.userId} style={styles.row}>
            <View style={styles.who}>
              <Text style={styles.name}>
                {member.displayName}
                {isSelf ? ' (you)' : ''}
              </Text>
              {member.role === 'admin' ? <Text style={styles.badge}>Admin</Text> : null}
            </View>
            {onMessage && !isSelf ? (
              <View style={styles.actions}>
                <Button label={`Message ${member.displayName}`} variant="quiet" onPress={() => onMessage(member)} />
              </View>
            ) : null}
            {manageable ? (
              <View style={styles.actions}>
                {member.role === 'member' ? (
                  <Button
                    label="Make admin"
                    variant="quiet"
                    disabled={busy || !canPromote(bubble)}
                    onPress={() => onSetRole(member, 'admin')}
                  />
                ) : (
                  <Button
                    label="Make member"
                    variant="quiet"
                    disabled={busy || !canDemote(bubble)}
                    onPress={() => onSetRole(member, 'member')}
                  />
                )}
                <Button label="Remove" variant="danger" disabled={busy} onPress={() => confirmRemove(member)} />
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  row: { borderBottomColor: colors.edge, borderBottomWidth: StyleSheet.hairlineWidth, padding: 14 },
  who: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  name: { color: colors.ink, flexShrink: 1, fontSize: 17, fontWeight: '600' },
  badge: {
    backgroundColor: colors.wash,
    borderRadius: 8,
    color: colors.brand,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-start' },
});
