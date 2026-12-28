import type { Bubble, BubbleMember, Role } from '@bubble/shared';
import { ActionSheetIOS, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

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
  onOpen(member: BubbleMember): void;
  onMessage(member: BubbleMember): void;
  /** Left out where nobody can be added. */
  onBring?(): void;
};

/** Everyone in the bubble, as faces. Tapping one opens their page; holding one shows what else you can do. */
export function PeopleStrip({ bubble, userId, busy, titles, onSetRole, onRemove, onOpen, onMessage, onBring }: Props) {
  const isAdmin = bubble.role === 'admin';

  function confirmRemove(member: BubbleMember) {
    Alert.alert(`Remove ${member.displayName}?`, 'They will lose access to this bubble’s history. Their other bubbles are not affected.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => onRemove(member) },
    ]);
  }

  function options(member: BubbleMember) {
    const choices: { label: string; danger?: boolean; run(): void }[] = [{ label: 'See their page', run: () => onOpen(member) }];
    if (member.userId !== userId) choices.push({ label: 'Send a message', run: () => onMessage(member) });
    if (isAdmin && member.role === 'member' && canPromote(bubble)) choices.push({ label: 'Make host', run: () => onSetRole(member, 'admin') });
    if (isAdmin && member.role === 'admin' && member.userId !== userId && canDemote(bubble)) choices.push({ label: 'Make member', run: () => onSetRole(member, 'member') });
    if (isAdmin && member.userId !== userId) choices.push({ label: 'Remove from bubble', danger: true, run: () => confirmRemove(member) });
    const danger = choices.findIndex((choice) => choice.danger);
    ActionSheetIOS.showActionSheetWithOptions(
      { title: member.displayName, options: [...choices.map((choice) => choice.label), 'Cancel'], cancelButtonIndex: choices.length, destructiveButtonIndex: danger < 0 ? undefined : danger },
      (index) => choices[index]?.run(),
    );
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} style={styles.bleed}>
      {orderMembers(bubble.members).map((member) => {
        const self = member.userId === userId;
        const held = titles?.get(member.userId)?.[0];
        const under = held ?? (member.role === 'admin' ? 'Host' : null);
        return (
          <Pressable
            key={member.userId}
            accessibilityRole="button"
            accessibilityLabel={[self ? 'You' : member.displayName, member.role === 'admin' ? 'host' : null, held].filter(Boolean).join(', ')}
            accessibilityHint="Hold for more"
            accessibilityActions={[{ name: 'longpress', label: 'More' }]}
            onAccessibilityAction={() => options(member)}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onLongPress={() => options(member)}
            onPress={() => (isAdmin && !self ? options(member) : onOpen(member))}
            style={({ pressed }) => [styles.person, pressed && styles.pressed]}>
            <Avatar initial={initialOf(member.displayName)} seed={member.userId} size={62} />
            <Text numberOfLines={1} style={styles.name}>
              {self ? 'You' : member.displayName}
            </Text>
            {under ? (
              <Text numberOfLines={2} style={styles.under}>
                {under}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
      {onBring ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Bring someone in" onPress={onBring} style={({ pressed }) => [styles.person, pressed && styles.pressed]}>
          <View style={styles.add}>
            <Icon name="plus" size={20} color={colors.quiet} />
          </View>
          <Text numberOfLines={2} style={[styles.name, styles.bring]}>
            Bring someone
          </Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  strip: { gap: 10, paddingHorizontal: 16 },
  person: { alignItems: 'center', gap: 2, width: 78 },
  pressed: { opacity: 0.6 },
  name: { color: colors.ink, fontSize: 14, fontWeight: '600', marginTop: 5, textAlign: 'center' },
  bring: { color: colors.quiet },
  under: { color: colors.quiet, fontSize: 12, textAlign: 'center' },
  add: { alignItems: 'center', borderColor: colors.line, borderRadius: 31, borderWidth: 1, height: 62, justifyContent: 'center', width: 62 },
});
