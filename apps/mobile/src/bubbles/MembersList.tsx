import type { Bubble, BubbleMember, Role } from '@bubble/shared';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { canDemote, canPromote, orderMembers } from '@/bubbles/rules';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';

type Props = {
  bubble: Bubble;
  userId: string;
  busy: boolean;
  /** Titles each person holds, by their id. */
  titles?: Map<string, string[]>;
  onSetRole(member: BubbleMember, role: Role): void;
  onRemove(member: BubbleMember): void;
  /** Opens a direct conversation with another member. */
  onMessage?(member: BubbleMember): void;
};

export function MembersList({ bubble, userId, busy, titles, onSetRole, onRemove, onMessage }: Props) {
  const isAdmin = bubble.role === 'admin';

  function confirmRemove(member: BubbleMember) {
    Alert.alert(`Remove ${member.displayName}?`, 'They will lose access to this bubble’s history. Their other bubbles are not affected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => onRemove(member) },
    ]);
  }

  /** Everything you can do with one member, kept out of the list until asked for. */
  function options(member: BubbleMember) {
    const choices: { label: string; danger?: boolean; run(): void }[] = [];
    if (onMessage) choices.push({ label: 'Send a message', run: () => onMessage(member) });
    if (isAdmin && member.role === 'member' && canPromote(bubble)) choices.push({ label: 'Make host', run: () => onSetRole(member, 'admin') });
    if (isAdmin && member.role === 'admin' && canDemote(bubble)) choices.push({ label: 'Make member', run: () => onSetRole(member, 'member') });
    if (isAdmin) choices.push({ label: 'Remove from bubble', danger: true, run: () => confirmRemove(member) });
    const danger = choices.findIndex((choice) => choice.danger);
    ActionSheetIOS.showActionSheetWithOptions(
      { title: member.displayName, options: [...choices.map((choice) => choice.label), 'Cancel'], cancelButtonIndex: choices.length, destructiveButtonIndex: danger < 0 ? undefined : danger },
      (index) => choices[index]?.run(),
    );
  }

  return (
    <View style={styles.list}>
      {orderMembers(bubble.members).map((member) => {
        const isSelf = member.userId === userId;
        const held = titles?.get(member.userId);
        return (
          <View key={member.userId} style={styles.row}>
            <Avatar initial={initialOf(member.displayName)} seed={member.userId} size={36} />
            <View style={styles.fill}>
              <View style={styles.top}>
                <Text numberOfLines={1} style={styles.name}>
                  {member.displayName}
                  {isSelf ? ' (you)' : ''}
                </Text>
                {member.role === 'admin' ? <Text style={styles.badge}>Host</Text> : null}
              </View>
              {held ? <Text style={styles.titles}>{held.join(', ')}</Text> : null}
            </View>
            {!isSelf && (onMessage || isAdmin) ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${member.displayName}`} accessibilityState={{ disabled: busy }} disabled={busy} hitSlop={10} onPress={() => options(member)} style={styles.more}>
                <Icon name="ellipsis" size={18} color={colors.quiet} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  row: { alignItems: 'center', borderBottomColor: colors.edge, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10 },
  fill: { flex: 1, gap: 2 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  titles: { color: colors.quiet, fontSize: 15 },
  more: { padding: 4 },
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
});
