import type { ReceivedInvitation } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { invitationCount } from '@/account/invitations';
import { Glass } from '@/front/Glass';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** Invitations that are still waiting, including the ones skipped on the cards. Opens the cards again, all of them. */
export function PendingInvites({ invitations, onReview }: { invitations: ReceivedInvitation[]; onReview(): void }) {
  if (invitations.length === 0) return null;
  const shown = invitations.slice(0, 3);
  return (
    <View style={styles.wrap}>
      <Glass press style={styles.card}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Review invitations, ${invitationCount(invitations.length)}`} onPress={onReview} style={styles.row}>
          <View style={[styles.stack, { width: 44 + (shown.length - 1) * 26 }]}>
            {shown.map((invitation, i) => (
              <View key={invitation.id} style={[styles.bubble, { left: i * 26, zIndex: shown.length - i }]}>
                <SoapBubble bubble={{ id: invitation.bubble.id, look: invitation.bubble.look }} size={44} />
              </View>
            ))}
          </View>
          <View style={styles.words}>
            <Text style={styles.title}>{invitationCount(invitations.length)}</Text>
            <Text numberOfLines={1} style={styles.meta}>
              {invitations.length === 1 ? `${invitations[0].bubbleName}${invitations[0].invitedBy ? ` · from ${invitations[0].invitedBy}` : ''}` : 'Swipe through and say yes or not now'}
            </Text>
          </View>
          <View style={styles.go}>
            <Text style={styles.goText}>Review</Text>
            <Icon name="chevron.right" size={13} color="#ffffff" />
          </View>
        </Pressable>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16 },
  card: { borderRadius: 28 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, padding: 14 },
  stack: { height: 44 },
  bubble: { position: 'absolute', top: 0 },
  words: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  meta: { color: colors.quiet, fontSize: 14 },
  go: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 18, flexDirection: 'row', gap: 4, height: 36, paddingHorizontal: 14 },
  goText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
