// Under your bubbles on the main page: one card that stays where it is while what is in it changes.
// Swipe left and it turns into photos from a while ago, right to go back. Swipe down for the one before, up for the one after.
import type { Bubble, FrontCards, LatestCard, MemoryCard } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, { clamp, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useAuth } from '@/auth/AuthProvider';
import { formatClock, fromDateString } from '@/events/rules';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';
import { AnyBubble } from '@/looks/AnyBubble';
import { CANDY, Squish } from '@/looks/cardLook';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { candyOf, Pic } from './parts';
import { ago } from './store';

const list = (all: string[]) => (all.length > 3 ? `${all.slice(0, 3).join(', ')} and ${all.length - 3} more` : all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : (all[0] ?? ''));
/** After this long with nothing new, it starts on a memory. */
const QUIET = 3 * 86_400_000;

type One = { key: string; bubble: Bubble; color: string; photo: string | null; hint: string; when: string; words: ReactNode; open(): void };

export function Newest({ bubbles }: { bubbles: Bubble[] }) {
  const router = useRouter();
  const dark = useColorScheme() === 'dark';
  const myId = useAuth().session?.user.id;
  const [cards, setCards] = useState<(FrontCards & { quiet: boolean }) | null>(null);
  // Only extra, so a failure keeps what is there and says nothing.
  const refresh = useCallback(() => void api.getFrontCards().then((next) => setCards({ ...next, quiet: !next.latest[0] || Date.now() - Date.parse(next.latest[0].post.at) > QUIET }), () => undefined), []);
  useFocusEffect(refresh);
  useLive(['feed', 'events', 'list', 'members'], refresh);
  if (!cards) return null;

  const go = (id: string, s: string, x: string) => router.push({ pathname: '/front/[id]', params: { id, s, x } });
  const latest = (card: LatestCard): One[] => {
    const bubble = bubbles.find((b) => b.id === card.bubbleId);
    if (!bubble) return [];
    const { post, photo } = card;
    const ink = photo ? colors.onPaperInk : colors.paperInk;
    const size = post.title.length > 60 ? 25 : post.title.length > 28 ? 31 : 42;
    const mine = post.by === myId;
    const who = mine ? 'You' : card.name;
    const plan = post.plan ? `${fromDateString(post.plan.date).toLocaleDateString('en-US', { weekday: 'long' })}, ${formatClock(post.plan.time)}` : '';
    const words = (
      <View style={{ gap: 8 }}>
        <Text numberOfLines={size === 42 ? 2 : 3} style={[s.title, { color: ink, fontSize: size, lineHeight: size * 1.08 }]}>{post.title}</Text>
        {plan || (post.body && !photo) ? <Text numberOfLines={2} style={[s.body, { color: ink }]}>{plan || post.body}</Text> : null}
        <View style={[s.line, { paddingTop: 8 }]}>
          <Avatar initial={initialOf(card.name)} seed={post.by} size={32} />
          <Text numberOfLines={1} style={[s.small, { color: ink, flex: 1 }]}>{post.thingId ? `${who} ${mine ? 'recommend' : 'recommends'} this` : who}</Text>
          {card.score !== null ? <Text style={[s.score, { color: ink }]}>{card.score.toFixed(1)}</Text> : post.loves.length > 0 ? <><Icon name="heart" size={20} color={ink} /><Text style={[s.small, { color: ink }]}>{post.loves.length}</Text></> : null}
        </View>
      </View>
    );
    const color = post.kind === 'tea' ? candyOf(post.by) : CANDY[post.kind === 'plan' ? 'plan' : 'list'][dark ? 1 : 0];
    return [{ key: post.id, bubble, color, photo, hint: `Opens it in ${bubble.name}`, when: ago(Date.parse(post.at)), words, open: () => (post.thingId ? go(bubble.id, 'item', post.thingId) : go(bubble.id, 'post', post.id)) }];
  };
  const memory = (card: MemoryCard): One[] => {
    const bubble = bubbles.find((b) => b.id === card.bubbleId);
    if (!bubble) return [];
    const day = new Date(card.at);
    const when = day.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
    const people = [...card.people].sort((a, b) => Number(b.id === myId) - Number(a.id === myId)).map((p) => (p.id === myId ? 'You' : p.name));
    const words = (
      <View style={{ gap: 4 }}>
        <Text numberOfLines={3} style={[s.title, { color: colors.onPaperInk, fontSize: 30, lineHeight: 34 }]}>Remember {card.title}?</Text>
        <Text numberOfLines={2} style={[s.small, { color: colors.onPaperInk }]}>{when}. {list(people)}.</Text>
      </View>
    );
    return [{ key: card.albumId, bubble, color: CANDY.lore[0], photo: card.photo, hint: `Opens the album in ${bubble.name}`, when: '', words, open: () => go(bubble.id, 'album', card.albumId) }];
  };
  const news = cards.latest.flatMap(latest);
  const memories = cards.memories.flatMap(memory);
  const quiet = memories.length > 0 && cards.quiet;
  const sides = [news, memories].filter((side) => side.length > 0);
  if (sides.length === 0) return null;
  // Something new starts it over, on the newest.
  return <Frame first={quiet ? sides.length - 1 : 0} key={sides.map((side) => side.map((one) => one.key).join()).join('|')} sides={sides} />;
}

/** The phone's own scrolling runs it, so it follows a finger exactly. The pages hold still and fade instead of moving. */
function Frame({ sides, first }: { sides: One[][]; first: number }) {
  const { width: screen, fontScale } = useWindowDimensions();
  const width = screen - 32;
  const height = Math.round(274 * Math.min(Math.max(fontScale, 1), 1.5));
  const end = sides.length - 1;
  // How far along it is, counted in sides.
  const x = useSharedValue(first);
  const [side, setSide] = useState(first);
  const onScroll = useAnimatedScrollHandler((e) => { x.set(e.contentOffset.x / width); });
  useAnimatedReaction(() => clamp(Math.round(x.get()), 0, end), (next, was) => { if (was !== null && next !== was) scheduleOnRN(setSide, next); });
  return (
    <View style={{ gap: 10 }}>
      <View style={[s.frame, { height, width }]}>
        <Animated.ScrollView alwaysBounceHorizontal={false} contentOffset={{ x: first * width, y: 0 }} directionalLockEnabled horizontal onScroll={onScroll} pagingEnabled scrollEventThrottle={16} showsHorizontalScrollIndicator={false}>
          {sides.map((all, i) => <Side all={all} height={height} i={i} key={i} on={side === i} width={width} x={x} />)}
        </Animated.ScrollView>
      </View>
      {end > 0 ? <View style={s.dots}>{sides.map((_, i) => <View key={i} style={[s.dot, side === i && s.dotOn]} />)}</View> : null}
    </View>
  );
}

/** The newest is at the bottom, so pulling down brings the one before it. */
function Side({ all, i, width, height, on, x }: { all: One[]; i: number; width: number; height: number; on: boolean; x: SharedValue<number> }) {
  const last = all.length - 1;
  // Which one it is on: 0 is the newest.
  const y = useSharedValue(0);
  const [now, setNow] = useState(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.set(last - e.contentOffset.y / height); });
  useAnimatedReaction(() => clamp(Math.round(y.get()), 0, last), (next, was) => { if (was !== null && next !== was) scheduleOnRN(setNow, next); });
  const held = useAnimatedStyle(() => ({ opacity: i ? clamp(x.get() - i + 1, 0, 1) : 1, transform: [{ translateX: (x.get() - i) * width }] }));
  const ink = all[now]?.photo ? colors.onPaperInk : colors.paperInk;
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} style={[{ height, width }, held]}>
      <Animated.ScrollView contentOffset={{ x: 0, y: last * height }} directionalLockEnabled onScroll={onScroll} pagingEnabled scrollEnabled={last > 0} scrollEventThrottle={16} scrollsToTop={false} showsVerticalScrollIndicator={false}>
        {all.map((one, n) => <Card height={height} i={i} key={one.key} last={last} n={n} on={on && now === n} one={one} x={x} y={y} />).reverse()}
      </Animated.ScrollView>
      {last > 0 ? <View pointerEvents="none" style={s.rail}>{all.map((one, n) => <View key={one.key} style={[s.pip, { backgroundColor: ink }, now === n && s.pipOn]} />)}</View> : null}
    </Animated.View>
  );
}

function Card({ one, n, last, i, on, height, x, y }: { one: One; n: number; last: number; i: number; on: boolean; height: number; x: SharedValue<number>; y: SharedValue<number> }) {
  const ink = one.photo ? colors.onPaperInk : colors.paperInk;
  // Newer ones lie on top, and fade away to show the one before.
  const held = useAnimatedStyle(() => ({ opacity: n === last ? 1 : clamp(1 - (y.get() - n), 0, 1), transform: [{ translateY: (last - y.get() - (last - n)) * height }] }));
  // The words go before the next ones come, so two never show at once.
  const words = useAnimatedStyle(() => {
    const down = y.get() - n;
    const over = x.get() - i;
    const away = (down < 0 && n === 0) || (down > 0 && n === last) ? 0 : Math.abs(down);
    return { opacity: clamp(1 - 2 * away, 0, 1) * clamp(1 - 2 * Math.abs(over), 0, 1), transform: [{ translateX: -70 * over }, { translateY: 60 * down }] };
  });
  return (
    <Animated.View accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} pointerEvents={on ? 'auto' : 'none'} style={[{ height }, held]}>
      <Squish button hint={one.hint} onPress={one.open} style={[s.card, { backgroundColor: one.color, height }]}>
        {one.photo ? (
          <>
            <Pic id={one.photo} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={['rgba(14,11,17,0.5)', 'rgba(14,11,17,0)', 'rgba(14,11,17,0.78)']} locations={[0, 0.42, 1]} pointerEvents="none" style={StyleSheet.absoluteFill} />
          </>
        ) : null}
        <Animated.View style={[s.inside, words]}>
          <View style={s.line}>
            <AnyBubble bubble={one.bubble} size={30} />
            <Text numberOfLines={1} style={[s.small, { color: ink, flex: 1 }]}>{one.bubble.name}</Text>
            <Text style={[s.when, { color: ink }]}>{one.when}</Text>
          </View>
          {one.words}
        </Animated.View>
      </Squish>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  frame: { borderCurve: 'continuous', borderRadius: 28, marginHorizontal: 16, overflow: 'hidden' },
  card: { borderCurve: 'continuous', borderRadius: 28, overflow: 'hidden', padding: 20 },
  inside: { flex: 1, justifyContent: 'space-between' },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  small: { fontSize: 16, fontWeight: '600' },
  when: { fontSize: 15, opacity: 0.75 },
  body: { fontSize: 17, lineHeight: 23, opacity: 0.85 },
  score: { fontSize: 26, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -0.8 },
  title: { fontWeight: '800', letterSpacing: -1.1 },
  dots: { alignSelf: 'center', flexDirection: 'row', gap: 6 },
  dot: { backgroundColor: colors.ink, borderRadius: 3, height: 6, opacity: 0.25, width: 6 },
  dotOn: { opacity: 0.9, width: 18 },
  rail: { bottom: 0, gap: 5, justifyContent: 'center', position: 'absolute', right: 8, top: 0 },
  pip: { borderRadius: 2, height: 4, opacity: 0.3, width: 4 },
  pipOn: { height: 14, opacity: 0.9 },
});
