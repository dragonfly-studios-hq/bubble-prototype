// Under your bubbles on the main page: the newest thing in any of them, or a memory when it has been quiet.
import type { Bubble, FrontCard } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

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

export function Newest({ bubbles }: { bubbles: Bubble[] }) {
  const router = useRouter();
  const dark = useColorScheme() === 'dark';
  const myId = useAuth().session?.user.id;
  const [card, setCard] = useState<FrontCard | null>(null);
  // Only extra, so a failure keeps what is there and says nothing.
  const refresh = useCallback(() => void api.getFrontCard().then(setCard, () => undefined), []);
  useFocusEffect(refresh);
  useLive(['feed', 'events', 'list', 'members'], refresh);

  const bubble = bubbles.find((b) => b.id === card?.bubbleId);
  if (!card || !bubble) return null;
  const open = (s: string, x: string) => router.push({ pathname: '/front/[id]', params: { id: bubble.id, s, x } });
  const ink = card.photo ? colors.onPaperInk : colors.paperInk;
  const top = (right: string) => <View style={s.line}><AnyBubble bubble={bubble} size={30} /><Text numberOfLines={1} style={[s.small, { color: ink, flex: 1 }]}>{bubble.name}</Text><Text style={[s.when, { color: ink }]}>{right}</Text></View>;
  const picture = card.photo ? (
    <>
      <Pic id={card.photo} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(14,11,17,0.5)', 'rgba(14,11,17,0)', 'rgba(14,11,17,0.78)']} locations={[0, 0.42, 1]} pointerEvents="none" style={StyleSheet.absoluteFill} />
    </>
  ) : null;

  if (card.kind === 'album') {
    const day = new Date(card.at);
    const when = day.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
    const people = [...card.people].sort((a, b) => Number(b.id === myId) - Number(a.id === myId)).map((p) => (p.id === myId ? 'You' : p.name));
    return (
      <Squish button hint={`Opens the album in ${bubble.name}`} onPress={() => open('album', card.albumId)} style={s.card}>
        {picture}
        {top('')}
        <View style={{ gap: 4, marginTop: 'auto' }}><Text numberOfLines={3} style={[s.title, { color: ink, fontSize: 30, lineHeight: 34 }]}>Remember {card.title}?</Text><Text style={[s.small, { color: ink }]}>{when}. {list(people)}.</Text></View>
      </Squish>
    );
  }

  const { post } = card;
  const size = post.title.length > 60 ? 25 : post.title.length > 28 ? 31 : 42;
  const color = post.kind === 'tea' ? candyOf(post.by) : CANDY[post.kind === 'plan' ? 'plan' : 'list'][dark ? 1 : 0];
  const mine = post.by === myId;
  const who = mine ? 'You' : card.name;
  const plan = post.plan ? `${fromDateString(post.plan.date).toLocaleDateString('en-US', { weekday: 'long' })}, ${formatClock(post.plan.time)}` : '';
  return (
    <Squish button hint={`Opens it in ${bubble.name}`} onPress={() => (post.thingId ? open('item', post.thingId) : open('post', post.id))} style={[s.card, { backgroundColor: color }]}>
      {picture}
      {top(ago(Date.parse(post.at)))}
      <View style={{ gap: 8, marginTop: 'auto' }}>
        <Text numberOfLines={4} style={[s.title, { color: ink, fontSize: size, lineHeight: size * 1.08 }]}>{post.title}</Text>
        {plan || (post.body && !card.photo) ? <Text numberOfLines={2} style={[s.body, { color: ink }]}>{plan || post.body}</Text> : null}
        <View style={[s.line, { paddingTop: 8 }]}>
          <Avatar initial={initialOf(card.name)} seed={post.by} size={32} />
          <Text numberOfLines={1} style={[s.small, { color: ink, flex: 1 }]}>{post.thingId ? `${who} ${mine ? 'recommend' : 'recommends'} this` : who}</Text>
          {card.score !== null ? <Text style={[s.score, { color: ink }]}>{card.score.toFixed(1)}</Text> : post.loves.length > 0 ? <><Icon name="heart" size={20} color={ink} /><Text style={[s.small, { color: ink }]}>{post.loves.length}</Text></> : null}
        </View>
      </View>
    </Squish>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 28, marginHorizontal: 16, minHeight: 284, overflow: 'hidden', padding: 20 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  small: { fontSize: 16, fontWeight: '600' },
  when: { fontSize: 15, opacity: 0.75 },
  body: { fontSize: 17, lineHeight: 23, opacity: 0.85 },
  score: { fontSize: 26, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -0.8 },
  title: { fontWeight: '800', letterSpacing: -1.1 },
});
