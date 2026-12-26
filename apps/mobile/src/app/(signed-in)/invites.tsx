import { ScrollView, StyleSheet, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { orderInvitations } from '@/account/invitations';
import { InviteRow } from '@/account/InviteRow';
import { EmptyInvites } from '@/home/InvitesBlock';
import { colors } from '@/theme';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Backdrop, Card } from '@/ui/Backdrop';

// Every invitation waiting on this person, newest link first.
export default function Invites() {
  const { account } = useAccount();
  const invitations = account ? orderInvitations(account.invitations) : [];
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" refreshControl={<AccountRefresh />}>
        {invitations.length === 0 ? (
          <EmptyInvites />
        ) : (
          <Card>
            {invitations.map((invitation, index) => (
              <View key={invitation.id} style={index > 0 && styles.divider}>
                <InviteRow invitation={invitation} />
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20 },
  divider: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
});
