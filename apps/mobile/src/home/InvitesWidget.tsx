import type { ReceivedInvitation } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { splitInvitations } from '@/account/invitations';
import { InviteRow } from '@/account/InviteRow';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Glass } from '@/ui/Glass';
import { Section } from '@/ui/Section';

/** The latest invitations, with a way to see the rest. Renders nothing when there are none. */
export function InvitesWidget({ invitations }: { invitations: ReceivedInvitation[] }) {
  const router = useRouter();
  const { shown, more } = splitInvitations(invitations);
  if (shown.length === 0) return null;
  return (
    <Section title="Invitations">
      <Glass>
        {shown.map((invitation, index) => (
          <View key={invitation.id} style={index > 0 && styles.divider}>
            <InviteRow invitation={invitation} />
          </View>
        ))}
        {more > 0 ? (
          <View style={styles.divider}>
            <Button label={`Show all (${invitations.length})`} variant="quiet" onPress={() => router.push('/invites')} />
          </View>
        ) : null}
      </Glass>
    </Section>
  );
}

export function EmptyInvites() {
  return <Text style={styles.empty}>No invitations right now.</Text>;
}

const styles = StyleSheet.create({
  divider: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
  empty: { color: colors.quiet, fontSize: 16, padding: 24, textAlign: 'center' },
});
