import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { hasUnusableLink } from '@/account/invitations';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { CatchUpFeed, FEED_PAGE } from '@/catchup/CatchUpFeed';
import { useCatchUp } from '@/catchup/useCatchUp';
import { ActionRow } from '@/home/ActionRow';
import { Hero } from '@/home/Hero';
import { InvitesBlock } from '@/home/InvitesBlock';
import { PinnedBlock } from '@/home/PinnedBlock';
import { actionsHidden, describeAction, rankPins } from '@/home/rules';
import { Block, Sheet } from '@/home/Sheet';
import { useHome } from '@/home/useHome';
import { useIntroductions } from '@/introductions/useIntroductions';
import { useLive } from '@/live/LiveProvider';
import { unreadNotificationsLabel } from '@/notifications/rules';
import { useUnreadNotifications } from '@/notifications/useNotifications';
import { PlansBlock, WIDGET_SIZE } from '@/plans/PlansBlock';
import { useUpcomingPlans } from '@/plans/usePlans';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop } from '@/ui/Glass';
import { Wordmark } from '@/ui/Wordmark';
import { Icon } from '@/ui/Icon';

const LOAD_AHEAD = 800;

/**
 * The previous Home page: intro card, invites, pinned, plans and the Catch up feed. It is not mounted by any route now
 * (Home and Bubbles became one page), but it still works and is tested, ready to bring back later.
 */
export function HomeScreen() {
  const router = useRouter();
  const { account, linkToken, problem, dismissLink, refresh: refreshAccount } = useAccount();
  const { status, home, problem: homeProblem, refresh } = useHome();
  const [refreshing, setRefreshing] = useState(false);
  const alerts = useUnreadNotifications();
  const intros = useIntroductions();
  const plans = useUpcomingPlans(WIDGET_SIZE);
  const { refresh: refreshPlans } = plans;
  const catchUp = useCatchUp(FEED_PAGE);
  const { refresh: refreshCatchUp, loadMore: loadMoreCatchUp } = catchUp;
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const pins = useMemo(() => rankPins(home?.pins ?? [], activity), [home, activity]);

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
        void refreshActivity();
      }
    }, [refresh, refreshPlans, refreshCatchUp, refreshActivity, account]),
  );

  if (!account) return null;

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccount(), refresh(), alerts.refresh(), intros.refresh(), refreshPlans(), refreshCatchUp(), refreshActivity()]);
    } finally {
      setRefreshing(false);
    }
  }

  // The feed keeps loading as the end of the page nears.
  function onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - LOAD_AHEAD) void loadMoreCatchUp();
  }

  // Invitations have their own block, so "Needs you" keeps only the other prompts.
  const prompts = home ? home.actions.filter((action) => action.kind !== 'invitation') : [];
  const hidden = home ? actionsHidden(home.actionCount, home.actions.length) : 0;
  const shownProblem = problem ?? (status === 'error' ? homeProblem : null);

  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          onScroll={onScroll}
          scrollEventThrottle={100}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
          <View style={styles.header}>
            <Wordmark />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={alerts.count > 0 ? `Notifications, ${unreadNotificationsLabel(alerts.count)}` : 'Notifications'}
              hitSlop={10}
              onPress={() => router.push('/notifications')}
              style={({ pressed }) => [styles.bell, pressed && styles.pressed]}>
              <Icon name="bell" size={26} color={colors.ink} />
              {alerts.count > 0 ? <View accessible={false} style={styles.dot} /> : null}
            </Pressable>
          </View>

          {hasUnusableLink(account, linkToken) ? (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>
                That invitation link can’t be used. It may have expired, already been used, or been sent to a different
                email address. Ask the person who invited you for a new one.
              </Text>
              <Button label="Dismiss" variant="quiet" onPress={dismissLink} />
            </View>
          ) : null}

          <Hero name={account.displayName ?? ''} />

          <Sheet>
            <InvitesBlock invitations={account.invitations} introductions={intros.introductions} onAnswered={intros.refresh} />

            <PinnedBlock pins={pins} onOpen={(id) => router.push({ pathname: '/feed/[id]', params: { id } })} />

            <PlansBlock plans={plans} />

            {prompts.length > 0 ? (
              <Block title="Needs you">
                {prompts.map((action) => {
                  const line = describeAction(action);
                  return <ActionRow key={`${action.kind}-${action.id}`} line={line} onPress={() => line.href && router.push(line.href)} />;
                })}
                {hidden > 0 ? <Text style={styles.copy}>{hidden} more waiting for you.</Text> : null}
              </Block>
            ) : null}

            {shownProblem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {shownProblem}
              </Text>
            ) : null}
          </Sheet>

          <CatchUpFeed catchUp={catchUp} />
        </ScrollView>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flexGrow: 1, paddingBottom: 120 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52, paddingBottom: 16, paddingHorizontal: 20, paddingTop: 4 },
  bell: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  dot: { backgroundColor: colors.brand, borderColor: '#fff', borderRadius: 6, borderWidth: 2, height: 12, position: 'absolute', right: 8, top: 8, width: 12 },
  pressed: { opacity: 0.6 },
  copy: { color: colors.quiet, fontSize: 16, paddingHorizontal: 16 },
  notice: { backgroundColor: '#fdf0ee', borderRadius: 16, gap: 4, marginBottom: 12, marginHorizontal: 16, padding: 16 },
  noticeText: { color: '#7a2b24', fontSize: 15, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 15, paddingHorizontal: 16, paddingTop: 12 },
});
