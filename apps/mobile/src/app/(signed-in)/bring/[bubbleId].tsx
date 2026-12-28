import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { AddConnectionsButton, InviteLinkButton, InviteReplies, IssuedCard, PendingInvitations, type Issued } from '@/bubbles/InvitePanels';
import { SuggestFriend } from '@/bubbles/SuggestFriend';
import { useBubbleAct } from '@/bubbles/useBubbleAct';
import { colors } from '@/theme';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Backdrop } from '@/ui/Backdrop';
import { Section } from '@/ui/Section';

/** Bringing someone into a bubble: hosts invite, everyone else suggests. */
export default function Bring() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const { account } = useAccount();
  const { act, busy, problem } = useBubbleAct();
  const [issued, setIssued] = useState<Issued | null>(null);
  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble || bubble.merge) return <Redirect href="/" />;
  return (
    <Backdrop>
    <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" refreshControl={<AccountRefresh />} style={styles.screen}>
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      {bubble.role === 'admin' ? (
        <>
          {issued ? <IssuedCard bubbleName={bubble.name} issued={issued} onDone={() => setIssued(null)} /> : null}
          <Text style={styles.copy}>Whoever joins can read everything already in {bubble.name}.</Text>
          <AddConnectionsButton bubble={bubble} busy={busy} />
          <InviteLinkButton bubble={bubble} busy={busy} act={act} onIssued={setIssued} />
          {bubble.invitations.length > 0 ? (
            <Section title="Waiting for an answer">
              <PendingInvitations bubble={bubble} busy={busy} act={act} />
            </Section>
          ) : null}
          {bubble.inviteReplies.length > 0 ? (
            <Section title="Said no" hint="From the last 30 days.">
              <InviteReplies bubble={bubble} />
            </Section>
          ) : null}
        </>
      ) : (
        <>
          <Text style={styles.copy}>Know someone who belongs in {bubble.name}? Tell the hosts. If one says yes, you get a link to send.</Text>
          <SuggestFriend bubble={bubble} />
        </>
      )}
    </ScrollView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 18, padding: 20, paddingBottom: 40 },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23 },
  error: { color: colors.danger, fontSize: 15 },
});
