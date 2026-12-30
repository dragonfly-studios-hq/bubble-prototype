import type { Bubble, EventSummary } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { describeWhere, formatClock, fromDateString, toDateString } from '@/events/rules';
import { Tap } from '@/front/parts';
import { Answers, TicketFace } from '@/front/TicketFace';
import { inViewerZone } from '@/home/rules';
import { nightStatus } from '@/hosting/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { Calendar } from '@/plans/Calendar';
import { PlanRow } from '@/plans/PlanRow';
import { useUpcomingPlans } from '@/plans/usePlans';
import { colors } from '@/theme';
import { Backdrop, Card } from '@/ui/Backdrop';

/** Behind the calendar on Home: every plan from every bubble on one calendar, and any free day starts a new one. */
export default function CalendarPage() {
  const router = useRouter();
  const { account } = useAccount();
  const { items, status, problem, answering, hasMore, loadingMore, loadMore, refresh, respond } = useUpcomingPlans(50);
  const [picked, setPicked] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [pulling, setPulling] = useState(false);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  // A calendar with some plans missing would be wrong, so the rest follow on their own.
  useEffect(() => {
    if (hasMore && !loadingMore && !problem) void loadMore();
  }, [hasMore, loadingMore, problem, loadMore]);

  const bubbles = account?.bubbles ?? [];
  const today = toDateString(new Date());
  const all = items.map((event) => inViewerZone(event));
  const plans = all.flatMap((event) => (event.localDate ? [{ date: event.localDate < today ? today : event.localDate, event, bubble: bubbles.find((b) => b.id === event.bubbleId) }] : []));
  const undated = all.filter((event) => !event.localDate);
  const day = picked && picked >= today ? picked : (plans[0]?.date ?? today);
  const on = plans.filter((plan) => plan.date === day);
  const open = (event: EventSummary) => router.push({ pathname: '/event/[eventId]', params: { eventId: event.id } });
  const planIn = (bubble: Bubble) => {
    setChoosing(false);
    // A merge has no page of its own to write on.
    if (bubble.merge) router.push({ pathname: '/new-event', params: { bubbleId: bubble.id } });
    else router.push({ pathname: '/front/[id]', params: { id: bubble.id, s: 'write', k: 'plan', x: day } });
  };

  if (status === 'loading') return <Backdrop><ActivityIndicator accessibilityLabel="Loading" color={colors.brand} style={{ paddingTop: 120 }} /></Backdrop>;
  return (
    <Backdrop>
      <ScrollView contentContainerStyle={s.body} contentInsetAdjustmentBehavior="automatic" refreshControl={<RefreshControl onRefresh={() => { setPulling(true); void refresh().finally(() => setPulling(false)); }} refreshing={pulling} tintColor={colors.brand} />}>
        {problem ? <View style={s.problem}><Text accessibilityRole="alert" style={s.quiet}>{problem}</Text><Tap label="Try again" onPress={() => void refresh()} quiet /></View> : null}
        <Calendar day={day} onPick={(date) => { setPicked(date); setChoosing(false); }} plans={plans} today={today} />
        {on.map(({ event, bubble }) => {
          const night = nightStatus(event);
          return (
            <TicketFace date={event.localDate!} key={event.id} lines={[[formatClock(event.localTime), describeWhere(event)].filter(Boolean).join(' · '), [bubble?.name, event.counts.yes > 0 ? `${event.counts.yes} going` : '', event.myResponse === 'no' ? 'You said no' : ''].filter(Boolean).join(' · ')].filter(Boolean)} onPress={() => open(event)} title={event.title}>
              {night ? <Tap label={night} onPress={() => open(event)} veil /> : <Answers going={event.myResponse === 'yes'} onGoing={() => answering || void respond(event, 'yes')} onUnsure={() => answering || void respond(event, 'maybe')} unsure={event.myResponse === 'maybe'} />}
            </TicketFace>
          );
        })}
        <View style={s.free}>
          {on.length === 0 ? <View style={{ gap: 3 }}><Text style={s.day}>{fromDateString(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</Text><Text style={s.quiet}>Nothing on yet.</Text></View> : null}
          {bubbles.length === 0 ? <Text style={s.quiet}>Join or create a bubble to plan something.</Text> : choosing ? (
            <>
              <Text style={s.quiet}>With which bubble?</Text>
              <ScrollView contentContainerStyle={{ gap: 14 }} horizontal showsHorizontalScrollIndicator={false}>
                {bubbles.map((bubble) => <Pressable accessibilityLabel={`Plan in ${bubble.name}`} accessibilityRole="button" key={bubble.id} onPress={() => planIn(bubble)} style={({ pressed }) => [s.pick, pressed && { opacity: 0.6 }]}><AnyBubble bubble={bubble} size={64} /><Text numberOfLines={2} style={s.name}>{bubble.name}</Text></Pressable>)}
              </ScrollView>
            </>
          ) : <Tap label={on.length > 0 ? 'Make another plan' : 'Make a plan'} onPress={() => (bubbles.length === 1 ? planIn(bubbles[0]!) : setChoosing(true))} quiet={on.length > 0} />}
        </View>
        {undated.length > 0 ? <View style={{ gap: 10 }}><Text style={s.day}>Still picking a day</Text>{undated.map((event) => <Card key={event.id}><PlanRow bubbleName={bubbles.find((b) => b.id === event.bubbleId)?.name ?? ''} busy={answering === event.id} event={event} onOpen={() => open(event)} onRespond={(response) => void respond(event, response)} /></Card>)}</View> : null}
      </ScrollView>
    </Backdrop>
  );
}

const s = StyleSheet.create({
  body: { gap: 20, padding: 14, paddingBottom: 48 },
  problem: { alignItems: 'center', gap: 10 },
  free: { gap: 14, paddingHorizontal: 6 },
  day: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  quiet: { color: colors.quiet, fontSize: 17, lineHeight: 23 },
  pick: { alignItems: 'center', gap: 6, width: 84 },
  name: { color: colors.ink, fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
