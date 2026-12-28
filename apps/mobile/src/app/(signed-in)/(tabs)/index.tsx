import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { hasUnusableLink } from '@/account/invitations';
import { useAuth } from '@/auth/AuthProvider';
import { rowOrder, sinceYouLeft } from '@/bubbles/rules';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { ActionRow } from '@/home/ActionRow';
import { Block } from '@/home/Block';
import { BubbleRow } from '@/home/BubbleRow';
import { InvitesBlock } from '@/home/InvitesBlock';
import { NewsLine } from '@/home/NewsLine';
import { CoverButton, CoverCard, NextPlan } from '@/home/NextPlan';
import { PlanLine } from '@/home/PlanLine';
import { actionsHidden, comingUp, describeAction } from '@/home/rules';
import { useAddMenu } from '@/home/useAddMenu';
import { useHome } from '@/home/useHome';
import { useIntroductions } from '@/introductions/useIntroductions';
import { useLive } from '@/live/LiveProvider';
import { PLAIN_LOOK } from '@/looks/looks';
import { afterEyebrow } from '@/merges/rules';
import { useMerges } from '@/merges/useMerges';
import { unreadNotificationsLabel } from '@/notifications/rules';
import { useUnreadNotifications } from '@/notifications/useNotifications';
import { useUpcomingPlans } from '@/plans/usePlans';
import { QuestionCard } from '@/questions/QuestionCard';
import { cardFor, nextQuestion } from '@/questions/rules';
import { useQuestions } from '@/questions/useQuestions';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { movesFor, sundayHeadline } from '@/titles/rules';
import { useSundays } from '@/titles/useSundays';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Wordmark } from '@/ui/Wordmark';
import { useNow } from '@/ui/useNow';
import { useLines } from '@/ui/useLines';

const NEWS_SHOWN = 5;
// More than are shown, so a repeating plan doesn't crowd out the rest.
const PLANS_LOADED = 8;
const WELCOME = { id: 'welcome', name: '', look: PLAIN_LOOK };

/** The one main page: a card to create or join a bubble, your bubbles in a row, one card for the next plan, Sunday's results or today's question, and what you missed. Everything else waits behind the plus or in its own tab. */
export default function Home() {
  const lines = useLines();
  const router = useRouter();
  const { account, linkToken, problem, dismissLink, refresh: refreshAccount } = useAccount();
  const { status, home, problem: homeProblem, refresh, setPins } = useHome();
  const [refreshing, setRefreshing] = useState(false);
  const alerts = useUnreadNotifications();
  const intros = useIntroductions();
  const plans = useUpcomingPlans(PLANS_LOADED);
  const { refresh: refreshPlans } = plans;
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const daily = useQuestions();
  const { refresh: refreshQuestions } = daily;
  const results = useSundays();
  const { refresh: refreshSundays } = results;
  const together = useMerges();
  const { refresh: refreshMerges } = together;
  const now = useNow();
  // The question answered on this visit stays up with its answers until you leave Home.
  const [answered, setAnswered] = useState<string | null>(null);
  const { activity, ready, refresh: refreshActivity } = useBubbleActivity();
  const bubbles = account?.bubbles ?? [];
  const add = useAddMenu(bubbles, refreshAccount);

  // Live changes refetch quietly; an account refresh is only needed when bubbles or invitations changed.
  useLive(['feed', 'events', 'members', 'invitations', 'dm', 'notifications'], () => void refresh());
  useLive(['members', 'invitations'], () => void refreshAccount());

  // Reload when the screen comes back into view and whenever the account changes (an invitation was answered).
  useFocusEffect(
    useCallback(() => {
      if (account) {
        void refresh();
        void refreshPlans();
        void refreshActivity();
        void refreshQuestions();
        void refreshSundays();
        void refreshMerges();
      }
    }, [refresh, refreshPlans, refreshActivity, refreshQuestions, refreshSundays, refreshMerges, account]),
  );
  useFocusEffect(useCallback(() => () => setAnswered(null), []));

  if (!account) return null;

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccount(), refresh(), alerts.refresh(), intros.refresh(), refreshPlans(), refreshActivity(), refreshQuestions(), refreshSundays(), refreshMerges()]);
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

  /** Holding a bubble in the row keeps it at the front, or lets it go. */
  function hold(id: string) {
    const bubble = bubbles.find((b) => b.id === id);
    if (!bubble || !home) return;
    const pinned = pinnedIds.includes(id);
    ActionSheetIOS.showActionSheetWithOptions({ title: bubble.name, options: [pinned ? 'Unpin' : 'Pin to the front', 'Cancel'], cancelButtonIndex: 1 }, (index) => {
      if (index === 0) void togglePin(id, !pinned);
    });
  }

  const ordered = rowOrder(bubbles, pinnedIds, activity, now);
  const news = sinceYouLeft(bubbles, activity);
  const next = plans.items.find((event) => bubbles.some((b) => b.id === event.bubbleId));
  const nextBubble = next && bubbles.find((b) => b.id === next.bubbleId);
  const question = daily.questions.find((q) => q.id === answered) ?? nextQuestion(daily.questions, ordered);
  const questionBubble = question && bubbles.find((b) => b.id === question.bubbleId);
  const sunday = ordered.flatMap((b) => results.sundays.filter((s) => s.bubbleId === b.id))[0];
  const sundayBubble = sunday && bubbles.find((b) => b.id === sunday.bubbleId);
  const popped = together.merges.popped[0];
  const card = plans.status === 'loading' || !daily.ready || !results.ready || !together.ready ? null : question?.id === answered && question ? 'question' : cardFor(next, question, sunday, now, popped);
  const later = card ? comingUp(plans.items, card === 'plan' ? next?.id : undefined, bubbles) : [];
  // Invitations have their own block, so "Needs you" keeps only the other prompts.
  const prompts = home ? home.actions.filter((action) => action.kind !== 'invitation') : [];
  const hidden = home ? actionsHidden(home.actionCount, home.actions.length) : 0;
  const shownProblem = problem ?? plans.problem ?? (answered ? daily.problem : null) ?? (status === 'error' ? homeProblem : null);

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
              {bubbles.length > 0 ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Add" onPress={add.open} style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
                  <Icon name="plus" size={23} color={colors.ink} />
                </Pressable>
              ) : null}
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

          <CoverCard bubble={WELCOME} title={bubbles.length === 0 ? 'Start with your people' : 'Start another bubble'} lines={bubbles.length === 0 ? ['A bubble is a private place for one group of friends.'] : []}>
            <CoverButton label="Create a bubble" onPress={() => router.push('/create-bubble')} />
            <CoverButton label="Join a bubble" quiet onPress={add.askForLink} />
          </CoverCard>

          {bubbles.length > 0 ? (
            <BubbleRow
              activity={activity}
              bubbles={ordered}
              pinnedIds={pinnedIds}
              onHold={hold}
              onOpen={(id) => router.push({ pathname: '/feed/[id]', params: { id } })}
            />
          ) : null}

          <InvitesBlock invitations={account.invitations} introductions={intros.introductions} merges={together.merges} bubbles={bubbles} onAnswered={intros.refresh} onMergeAnswered={refreshMerges} onJoined={refreshAccount} />

          {bubbles.length === 0 ? null : card === 'popped' && popped ? (
            <CoverCard bubble={popped.bubble} title={popped.bubble.name} lines={[afterEyebrow(popped.night, now)]}>
              <CoverButton label="See the photos and people" onPress={() => router.push({ pathname: '/merged/[mergeId]', params: { mergeId: popped.id } })} />
            </CoverCard>
          ) : card === 'sunday' && sunday && sundayBubble ? (
            <CoverCard bubble={sundayBubble} title={sundayHeadline(sunday, userId)} lines={[`${sundayBubble.name}, Sunday’s results`]}>
              <CoverButton
                label={movesFor(sunday.titles, userId).length > 1 ? 'See who else moved' : 'See the week'}
                onPress={() => router.push({ pathname: '/sunday/[bubbleId]', params: { bubbleId: sunday.bubbleId } })}
              />
            </CoverCard>
          ) : card === 'question' && question && questionBubble ? (
            <QuestionCard
              bubble={questionBubble}
              busy={daily.answering}
              question={question}
              userId={userId}
              onAnswer={(key) => {
                setAnswered(question.id);
                void daily.answer(question, key);
              }}
              onOpen={() => router.push({ pathname: '/question/[bubbleId]', params: { bubbleId: question.bubbleId } })}
            />
          ) : card === 'plan' && next && nextBubble ? (
            <NextPlan
              bubble={nextBubble}
              busy={plans.answering === next.id}
              event={next}
              onOpen={() => router.push({ pathname: '/event/[eventId]', params: { eventId: next.id } })}
              onRespond={(response) => void plans.respond(next, response)}
            />
          ) : card === 'none' && plans.status === 'ready' ? (
            <CoverCard bubble={ordered[0]!} title="Nothing planned yet" lines={['Somebody has to say when.']}>
              <CoverButton label="Make a plan" onPress={add.plan} />
            </CoverCard>
          ) : null}

          {prompts.length > 0 ? (
            <Block title="Needs you">
              {prompts.map((action) => {
                const line = describeAction(action);
                return <ActionRow key={`${action.kind}-${action.id}`} line={line} onPress={() => line.href && router.push(line.href)} />;
              })}
              {hidden > 0 ? <Text style={styles.copy}>{hidden} more waiting for you.</Text> : null}
            </Block>
          ) : null}

          {bubbles.length > 0 && ready ? (
            <Block
              title="Since you left"
              action={
                <Pressable accessibilityRole="button" accessibilityLabel="See everything" hitSlop={10} onPress={() => router.push('/catch-up')}>
                  <Text style={styles.link}>See everything</Text>
                </Pressable>
              }>
              {news.length === 0 ? <Text style={styles.copy}>You’re all caught up.</Text> : null}
              {news.slice(0, NEWS_SHOWN).map((item) => (
                <NewsLine
                  key={item.bubble.id}
                  news={item}
                  onPress={() => router.push({ pathname: '/feed/[id]', params: { id: item.bubble.id, tab: item.latest.tab } })}
                />
              ))}
            </Block>
          ) : null}

          {later.length > 0 ? (
            <Block
              title="Coming up"
              action={
                plans.total > 1 ? (
                  <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.push('/plans')}>
                    <Text style={styles.link}>All {plans.total} plans</Text>
                  </Pressable>
                ) : null
              }>
              {later.map((event) => (
                <PlanLine
                  key={event.id}
                  bubble={bubbles.find((b) => b.id === event.bubbleId)!}
                  event={event}
                  onPress={() => router.push({ pathname: '/event/[eventId]', params: { eventId: event.id } })}
                />
              ))}
            </Block>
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
  link: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 16, paddingHorizontal: 16, paddingVertical: 4 },
  notice: { backgroundColor: colors.dangerWash, borderRadius: 16, gap: 4, marginHorizontal: 16, padding: 16 },
  noticeText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  error: { color: colors.danger, fontSize: 15, paddingHorizontal: 16 },
});
