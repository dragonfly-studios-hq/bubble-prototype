import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { hasUnusableLink } from '@/account/invitations';
import { useAuth } from '@/auth/AuthProvider';
import { leaveAction } from '@/bubbles/rules';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { BubbleCards } from '@/home/BubbleCards';
import { dailyLine, hey } from '@/home/dailyLine';
import { holdMenu } from '@/home/holdMenu';
import { InvitesBlock } from '@/home/InvitesBlock';
import { CoverButton, CoverCard } from '@/home/NextPlan';
import { PendingInvites } from '@/home/PendingInvites';
import { cardOrder } from '@/home/rules';
import { useHome } from '@/home/useHome';
import { useIntroductions } from '@/introductions/useIntroductions';
import { useLive } from '@/live/LiveProvider';
import { PLAIN_LOOK } from '@/looks/looks';
import { afterEyebrow } from '@/merges/rules';
import { useMerges } from '@/merges/useMerges';
import { unreadNotificationsLabel } from '@/notifications/rules';
import { useUnreadNotifications } from '@/notifications/useNotifications';
import { api } from '@/lib/supabase';
import { chooseMute } from '@/safety/chooseMute';
import { colors } from '@/theme';
import { Newest } from '@/front/Newest';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Wordmark } from '@/ui/Wordmark';
import { useNow } from '@/ui/useNow';
import { useLines } from '@/ui/useLines';

const WELCOME = { id: 'welcome', name: '', look: PLAIN_LOOK };

/** The one main page: a card to create or join a bubble, your bubbles in a row, and anyone waiting for an answer. Plans wait behind the calendar. */
export default function Home() {
  const lines = useLines();
  const router = useRouter();
  const { account, linkToken, problem, dismissLink, refresh: refreshAccount } = useAccount();
  const userId = useAuth().session?.user.id;
  const { status, home, problem: homeProblem, refresh, setPins } = useHome();
  const [refreshing, setRefreshing] = useState(false);
  const alerts = useUnreadNotifications();
  const intros = useIntroductions();
  const together = useMerges();
  const { refresh: refreshMerges } = together;
  const now = useNow();
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const bubbles = account?.bubbles ?? [];

  // Live changes refetch quietly; an account refresh is only needed when bubbles or invitations changed.
  useLive(['feed', 'events', 'members', 'invitations', 'dm', 'notifications'], () => void refresh());
  useLive(['members', 'invitations'], () => void refreshAccount());

  // Reload when the screen comes back into view and whenever the account changes (an invitation was answered).
  useFocusEffect(
    useCallback(() => {
      if (account) {
        void refresh();
        void refreshActivity();
        void refreshMerges();
      }
    }, [refresh, refreshActivity, refreshMerges, account]),
  );

  if (!account) return null;

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccount(), refresh(), alerts.refresh(), intros.refresh(), refreshActivity(), refreshMerges()]);
    } finally {
      setRefreshing(false);
    }
  }

  async function togglePin(id: string, pin: boolean) {
    try {
      setPins(await api.setPin(id, pin));
    } catch (error) {
      Alert.alert(pin ? 'Couldn’t pin it' : 'Couldn’t unpin it', toBubbleError(error).message);
      await refresh();
    }
  }

  const pinnedIds = home?.pins.map((pin) => pin.id) ?? [];

  /** Holding a bubble in the row offers to pin it to the front, mute it, or leave it. */
  async function hold(id: string) {
    const bubble = bubbles.find((b) => b.id === id);
    if (!bubble || !home) return;
    const pinned = pinnedIds.includes(id);
    let muted = false;
    try {
      muted = (await api.listMutes()).includes(id);
    } catch {
      // The menu still works without knowing; muting again just flips it.
    }
    const { actions, ...sheet } = holdMenu(pinned, muted);
    ActionSheetIOS.showActionSheetWithOptions({ title: bubble.name, ...sheet }, (index) => {
      const action = actions[index];
      if (action === 'pin') void togglePin(id, !pinned);
      if (action === 'mute') {
        if (muted) void toggleMute(id, false);
        else chooseMute((hours) => void toggleMute(id, hours));
      }
      if (action === 'leave') leave(id);
    });
  }

  /** `hours` is how long to mute for (null for until turned back on), or false to turn alerts back on. */
  async function toggleMute(id: string, hours: number | null | false) {
    try {
      if (hours === false) await api.setMute(id, false);
      else await api.muteBubble(id, hours);
    } catch (error) {
      Alert.alert(hours === false ? 'Couldn’t unmute it' : 'Couldn’t mute it', toBubbleError(error).message);
    }
  }

  /** A member can leave from here. A host has to hand over or close first, and that is on the bubble’s page. */
  function leave(id: string) {
    const bubble = bubbles.find((b) => b.id === id);
    if (!bubble || !userId) return;
    if (leaveAction(bubble, userId) !== 'leave') {
      router.push({ pathname: '/bubble/[id]', params: { id } });
      return;
    }
    Alert.alert(`Leave ${bubble.name}?`, 'You will lose access to its history. You can only rejoin if someone invites you again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () => {
          api
            .leaveBubble(id)
            .then(refreshAccount)
            .catch((error) => Alert.alert('Couldn’t leave', toBubbleError(error).message));
        },
      },
    ]);
  }

  const ordered = cardOrder(bubbles, pinnedIds, activity);
  // A bubble made for one night, just after it pops: this is the way back to it.
  const popped = bubbles.length > 0 ? together.merges.popped[0] : undefined;
  const invited = account.invitations.length;
  const shownProblem = problem ?? (status === 'error' ? homeProblem : null);

  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
          <View style={styles.header}>
            <Wordmark />
            <View style={styles.tools}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={alerts.count > 0 ? `Notifications, ${unreadNotificationsLabel(alerts.count)}` : 'Notifications'}
                onPress={() => router.push('/notifications')}
                style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
                <Icon name="bell" size={23} color={colors.ink} />
                {alerts.count > 0 ? <View accessible={false} style={[styles.dot, lines.cutout]} /> : null}
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Calendar" onPress={() => router.push('/calendar')} style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
                <Icon name="calendar" size={23} color={colors.ink} />
              </Pressable>
            </View>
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

          <CoverCard hello={hey(account.displayName)} bubble={WELCOME} title={dailyLine(now)} lines={bubbles.length === 0 ? ['A bubble is a private place for one group of friends.'] : []}>
            <CoverButton label="Create a bubble" onPress={() => router.push('/create-bubble')} />
            <CoverButton label={invited > 0 ? `Join a bubble (${invited})` : 'Join a bubble'} name={invited > 0 ? `Join a bubble, ${invited} waiting` : undefined} quiet onPress={() => router.push('/invites')} />
          </CoverCard>

          {bubbles.length > 0 ? (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>
                Your bubbles
              </Text>
              <BubbleCards
                activity={activity}
                bubbles={ordered}
                pinnedIds={pinnedIds}
                onHold={hold}
                onOpen={(id) => router.push({ pathname: '/front/[id]', params: { id } })}
                onPin={(id, pin) => void togglePin(id, pin)}
              />
            </View>
          ) : null}

          <PendingInvites invitations={account.invitations} onReview={() => router.push({ pathname: '/invite-cards', params: { all: '1' } })} />

          <InvitesBlock invitations={[]} introductions={intros.introductions} merges={together.merges} bubbles={bubbles} onAnswered={intros.refresh} onMergeAnswered={refreshMerges} onJoined={refreshAccount} />

          {bubbles.length > 0 ? <Newest bubbles={ordered} /> : null}

          {popped ? (
            <CoverCard bubble={popped.bubble} title={popped.bubble.name} lines={[afterEyebrow(popped.night, now)]}>
              <CoverButton label="See the photos and people" onPress={() => router.push({ pathname: '/merged/[mergeId]', params: { mergeId: popped.id } })} />
            </CoverCard>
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
  body: { flexGrow: 1, gap: 24, paddingBottom: 120 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: -8, minHeight: 52, paddingLeft: 16, paddingRight: 8 },
  tools: { flexDirection: 'row' },
  tool: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  dot: { backgroundColor: colors.brand, borderRadius: 6, borderWidth: 2, height: 12, position: 'absolute', right: 9, top: 9, width: 12 },
  pressed: { opacity: 0.6 },
  notice: { backgroundColor: colors.dangerWash, borderRadius: 16, gap: 4, marginHorizontal: 16, padding: 16 },
  noticeText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 15, paddingHorizontal: 16 },
  section: { gap: 12 },
  heading: { color: colors.ink, fontSize: 24, fontWeight: '700', letterSpacing: -0.5, paddingHorizontal: 16 },
});
