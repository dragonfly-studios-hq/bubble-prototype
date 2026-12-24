import { toBubbleError, type PinnedBubble } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { hasUnusableLink } from '@/account/invitations';
import { CatchUpWidget, CATCH_UP_WIDGET_SIZE } from '@/catchup/CatchUpWidget';
import { useCatchUp } from '@/catchup/useCatchUp';
import { ActionRow } from '@/home/ActionRow';
import { InvitesWidget } from '@/home/InvitesWidget';
import { JoinWidget } from '@/home/JoinWidget';
import { PinnedBubbles } from '@/home/PinnedBubbles';
import { actionsHidden, describeAction, threadHref, threadKey } from '@/home/rules';
import { ThreadRow } from '@/home/ThreadRow';
import { useHome } from '@/home/useHome';
import { IntroductionsWidget } from '@/introductions/IntroductionsWidget';
import { useIntroductions } from '@/introductions/useIntroductions';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { PlansWidget, WIDGET_SIZE } from '@/plans/PlansWidget';
import { useUpcomingPlans } from '@/plans/usePlans';
import { unreadNotificationsLabel } from '@/notifications/rules';
import { useUnreadNotifications } from '@/notifications/useNotifications';
import { UnreadBadge } from '@/messages/UnreadBadge';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Glass } from '@/ui/Glass';
import { Section } from '@/ui/Section';

export default function Home() {
  const router = useRouter();
  const { account, linkToken, problem, dismissLink, refresh: refreshAccount } = useAccount();
  const { status, home, problem: homeProblem, refresh, setPins } = useHome();
  const [reordering, setReordering] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinProblem, setPinProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const alerts = useUnreadNotifications();
  const intros = useIntroductions();
  const plans = useUpcomingPlans(WIDGET_SIZE);
  const { refresh: refreshPlans } = plans;
  const catchUp = useCatchUp(CATCH_UP_WIDGET_SIZE);
  const { refresh: refreshCatchUp } = catchUp;

  // Live changes refetch quietly; an account refresh is only needed when bubbles or invitations changed.
  useLive(['feed', 'events', 'members', 'invitations', 'dm', 'notifications'], () => void refresh());
  useLive(['members', 'invitations'], () => void refreshAccount());

  // Reload when the screen comes back into view and whenever the account changes (an invitation was answered).
  useFocusEffect(
    useCallback(() => {
      if (account) {
        void refresh();
        void refreshPlans();
        void refreshCatchUp();
      }
    }, [refresh, refreshPlans, refreshCatchUp, account]),
  );

  if (!account) return null;

  async function changePins(run: () => Promise<PinnedBubble[]>) {
    setPinBusy(true);
    setPinProblem(null);
    try {
      setPins(await run());
    } catch (error) {
      const failure = toBubbleError(error);
      setPinProblem(failure.message);
      if (failure.code === 'version_conflict' || failure.code === 'not_found') await refresh();
    } finally {
      setPinBusy(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccount(), refresh(), alerts.refresh(), intros.refresh(), refreshPlans(), refreshCatchUp()]);
    } finally {
      setRefreshing(false);
    }
  }

  const openBubble = (id: string) => router.push({ pathname: '/feed/[id]', params: { id } });
  // Invitations have their own widget, so "Needs you" keeps only the other prompts.
  const prompts = home ? home.actions.filter((action) => action.kind !== 'invitation') : [];
  const hidden = home ? actionsHidden(home.actionCount, home.actions.length) : 0;
  const shownProblem = pinProblem ?? problem ?? (status === 'error' ? homeProblem : null);

  return (
    <Backdrop>
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.body}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
        <Text accessibilityRole="header" style={styles.title}>
          Hi, {account.displayName}
        </Text>

        {hasUnusableLink(account, linkToken) ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              That invitation link can’t be used. It may have expired, already been used, or been sent to a different
              email address. Ask the person who invited you for a new one.
            </Text>
            <Button label="Dismiss" variant="quiet" onPress={dismissLink} />
          </View>
        ) : null}

        <JoinWidget />

        <InvitesWidget invitations={account.invitations} />

        <IntroductionsWidget introductions={intros.introductions} onAnswered={intros.refresh} />

        <Section title="Pinned">
          {home && home.pins.length > 0 ? (
            <Glass style={styles.pinned}>
              <PinnedBubbles
                pins={home.pins}
                reordering={reordering}
                busy={pinBusy}
                onOpen={openBubble}
                onMove={(next) => void changePins(() => api.reorderPins(next.map((pin) => pin.id)))}
                onUnpin={(id) => void changePins(() => api.setPin(id, false))}
                onToggleReorder={() => setReordering((on) => !on)}
              />
            </Glass>
          ) : (
            <Text style={styles.copy}>Pin a bubble from the Bubbles tab and it shows up here.</Text>
          )}
        </Section>

        <PlansWidget plans={plans} />

        <CatchUpWidget catchUp={catchUp} />

        {prompts.length > 0 ? (
          <Section title="Needs you">
            {prompts.map((action) => {
              const line = describeAction(action);
              return <ActionRow key={`${action.kind}-${action.id}`} line={line} onPress={() => line.href && router.push(line.href)} />;
            })}
            {hidden > 0 ? <Text style={styles.copy}>{hidden} more waiting for you.</Text> : null}
          </Section>
        ) : null}

        {home ? (
          <Glass>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={alerts.count > 0 ? `Notifications, ${unreadNotificationsLabel(alerts.count)}` : 'Notifications'}
              onPress={() => router.push('/notifications')}
              style={({ pressed }) => [styles.messages, pressed && styles.pressed]}>
              <Text style={styles.messagesLabel}>Notifications</Text>
              <UnreadBadge count={alerts.count} label={unreadNotificationsLabel(alerts.count)} />
            </Pressable>
          </Glass>
        ) : null}

        {home && home.recent.length > 0 ? (
          <Section title="Recent conversations">
            {home.recent.map((thread) => (
              <ThreadRow key={threadKey(thread)} thread={thread} onPress={() => router.push(threadHref(thread))} />
            ))}
          </Section>
        ) : null}

        {shownProblem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {shownProblem}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 24, paddingHorizontal: 24, paddingVertical: 24 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 16 },
  pressed: { opacity: 0.7 },
  pinned: { padding: 12 },
  messages: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between', padding: 16 },
  messagesLabel: { color: colors.ink, fontSize: 19, fontWeight: '600' },
  notice: { backgroundColor: '#fdf0ee', borderRadius: 16, gap: 4, padding: 16 },
  noticeText: { color: '#7a2b24', fontSize: 15, lineHeight: 21 },
  error: { color: '#b3261e', fontSize: 15 },
});
