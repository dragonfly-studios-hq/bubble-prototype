import { Redirect, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { AddConnectionsButton, InviteLinkButton, InviteReplies, IssuedCard, PendingInvitations, ReferForm, ReferralReview, type Act, type Issued } from '@/bubbles/InvitePanels';
import { LeavePanel } from '@/bubbles/LeavePanel';
import { MembersList } from '@/bubbles/MembersList';
import { api } from '@/lib/supabase';
import { MutePanel } from '@/safety/MutePanel';
import { ReportsPanel } from '@/safety/ReportsPanel';
import { colors } from '@/theme';
import { SeasonCard } from '@/titles/SeasonCard';
import { titlesByPerson } from '@/titles/rules';
import { useTitles } from '@/titles/useTitles';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';

// Errors that mean the screen is showing out-of-date data.
const STALE = new Set(['forbidden', 'not_found', 'not_member', 'last_admin', 'admin_limit', 'host_limit']);

export default function BubbleInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { account, refresh } = useAccount();
  const { session } = useAuth();
  const action = useAction();
  const [issued, setIssued] = useState<Issued | null>(null);

  // Nice to have here, so a failure is left for the titles page to explain.
  const { page: titles, refresh: refreshTitles } = useTitles(id);
  useFocusEffect(
    useCallback(() => {
      void refreshTitles();
    }, [refreshTitles]),
  );

  const bubble = account?.bubbles.find((b) => b.id === id);
  const userId = session?.user.id;
  // Leaving, closing or being removed makes the bubble disappear from the account.
  if (!bubble || !userId) return <Redirect href="/" />;

  const isAdmin = bubble.role === 'admin';
  const act: Act = async (work) => {
    const ok = await action.run(
      async () => {
        await work();
        await refresh();
      },
      (error) => {
        if (STALE.has(error.code)) void refresh();
      },
    );
    return ok;
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: bubble.name }} />
      <ScrollView
        contentContainerStyle={styles.body}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<AccountRefresh />}>
        {bubble.description ? <Text style={styles.description}>{bubble.description}</Text> : null}

        {action.problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {action.problem}
          </Text>
        ) : null}

        {issued ? <IssuedCard bubbleName={bubble.name} issued={issued} onDone={() => setIssued(null)} /> : null}

        {titles && !bubble.merge ? <SeasonCard bubble={bubble} page={titles} onPress={() => router.push({ pathname: '/titles/[bubbleId]', params: { bubbleId: bubble.id } })} /> : null}

        {isAdmin && !bubble.merge ? (
          <Section title="Look" hint="Theme, cover and name style. Everyone in the bubble sees what you choose.">
            <Button label="Make it yours" variant="quiet" onPress={() => router.push({ pathname: '/customise/[id]', params: { id: bubble.id } })} />
          </Section>
        ) : null}

        {bubble.merge ? null : (
          <>
        <Section title="Past gatherings" hint="Pictures and notes from get-togethers your bubble has had.">
          <Button
            label="See past gatherings"
            variant="quiet"
            onPress={() => router.push({ pathname: '/events/[bubbleId]', params: { bubbleId: bubble.id, scope: 'past' } })}
          />
        </Section>

        <Section title="Recommendations" hint="Activities your bubble has recommended, to find again later.">
          <Button
            label="See recommendation history"
            variant="quiet"
            onPress={() => router.push({ pathname: '/recommendations/[id]', params: { id: bubble.id } })}
          />
        </Section>
          </>
        )}

        <Section title={`Members (${bubble.members.length})`}>
          <MembersList
            bubble={bubble}
            userId={userId}
            busy={action.busy}
            titles={titles && !bubble.merge ? titlesByPerson(titles.titles) : undefined}
            onSetRole={(member, role) => void act(() => api.setMemberRole(bubble.id, member.userId, role))}
            onRemove={(member) => void act(() => api.removeMember(bubble.id, member.userId))}
            onMessage={(member) => router.push({ pathname: '/messages/[userId]', params: { userId: member.userId } })}
          />
        </Section>

        <MutePanel bubbleId={bubble.id} />

        {isAdmin ? (
          <>
            <ReportsPanel bubbleId={bubble.id} />
            {bubble.merge ? null : (
              <>
            {bubble.referrals.length > 0 ? (
              <Section title="Referrals to review">
                <ReferralReview bubble={bubble} busy={action.busy} act={act} onIssued={setIssued} />
              </Section>
            ) : null}
            <Section
              title="Invite people"
              hint="New members can read this bubble’s existing posts and recommendations. Add people you’re connected with, or share an invite link that works once and expires after 7 days.">
              <AddConnectionsButton bubble={bubble} busy={action.busy} />
              <InviteLinkButton bubble={bubble} busy={action.busy} act={act} onIssued={setIssued} />
            </Section>
            {bubble.inviteReplies.length > 0 ? (
              <Section title="Declined invitations" hint="Replies from the last 30 days.">
                <InviteReplies bubble={bubble} />
              </Section>
            ) : null}
            {bubble.invitations.length > 0 ? (
              <Section title="Pending invitations">
                <PendingInvitations bubble={bubble} busy={action.busy} act={act} />
              </Section>
            ) : null}
              </>
            )}
          </>
        ) : bubble.merge ? null : (
          <Section title="Refer someone" hint="A host reviews your referral before an invitation goes out.">
            <ReferForm bubble={bubble} busy={action.busy} act={act} />
          </Section>
        )}

        <View style={styles.leave}>
          <LeavePanel bubble={bubble} userId={userId} busy={action.busy} act={act} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { gap: 24, padding: 20, paddingBottom: 40 },
  description: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  error: { color: colors.danger, fontSize: 15 },
  leave: { marginTop: 8 },
});
