import { ScrollView, StyleSheet, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { orderInvitations } from '@/account/invitations';
import { InviteRow } from '@/account/InviteRow';
import { useJoinLink } from '@/account/useJoinLink';
import { EmptyInvites } from '@/home/InvitesBlock';
import { colors } from '@/theme';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Backdrop, Card } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';

/** Where joining starts: the invitations waiting for you, and a place to paste a link. */
export default function Invites() {
  const { account } = useAccount();
  const askForLink = useJoinLink();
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
        <Button label="I have an invite link" variant="quiet" onPress={askForLink} />
      </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  body: { gap: 16, padding: 20 },
  divider: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
});
