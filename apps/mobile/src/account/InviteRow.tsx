import type { ReceivedInvitation } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** One invitation waiting. Tapping it opens what the bubble is, where it can be answered. */
export function InviteRow({ invitation }: { invitation: ReceivedInvitation }) {
  const router = useRouter();
  const from = invitation.invitedBy ? `Invited by ${invitation.invitedBy}` : 'Invited you';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${invitation.bubbleName}. ${from}`}
      onPress={() => router.push({ pathname: '/invite-to/[invitationId]', params: { invitationId: invitation.id } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <SoapBubble bubble={invitation.bubble} size={48} />
      <View style={styles.text}>
        <Text style={styles.title}>{invitation.bubbleName}</Text>
        <Text style={styles.copy}>{from}</Text>
      </View>
      <Icon name="chevron.right" size={14} color={colors.quiet} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  text: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15 },
  pressed: { opacity: 0.6 },
});
