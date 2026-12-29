// TRIAL: under your bubbles on the main page, the newest thing in each one. One card a bubble, so it ends.
import type { Bubble } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { fromDateString } from '@/events/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { CANDY, Squish } from '@/looks/cardLook';
import { colors } from '@/theme';
import { Pic, teaOf, Who } from './parts';
import { ME, scoreOf, useData, type Data, type Post } from './store';

export function Newest({ bubbles }: { bubbles: Bubble[] }) {
  return (
    <ScrollView accessibilityLabel="New in your bubbles" contentContainerStyle={s.row} decelerationRate="fast" horizontal showsHorizontalScrollIndicator={false} snapToInterval={WIDE + 12} style={s.strip}>
      {bubbles.map((bubble, i) => <One bubble={bubble} key={bubble.id} turn={i} />)}
    </ScrollView>
  );
}

/** Every bubble starts from the same examples, so each shows a different one until you post in it. */
const EXAMPLES = ['job', 'falls', 'sur-post', 'keys', 'dumplings', 'bangs'];
function pick(data: Data, turn: number): Post | undefined {
  const all = [...data.posts].sort((a, b) => b.at - a.at);
  return all.find((p) => p.by === ME) ?? all.find((p) => p.id === EXAMPLES[turn % EXAMPLES.length]) ?? all[0];
}

function One({ bubble, turn }: { bubble: Bubble; turn: number }) {
  const router = useRouter();
  const dark = useColorScheme() === 'dark';
  const data = useData(bubble.id);
  const post = pick(data, turn);
  if (!post) return null;
  const item = data.items.find((i) => i.id === post.itemId);
  const album = data.albums.find((a) => a.id === post.albumId);
  const added = album?.photos.filter((p) => p.by === post.by) ?? [];
  const photo = post.photos[0] ?? item?.photo ?? added[0]?.src;
  const ink = photo || dark ? '#ffffff' : '#17131b';
  const shade = dark ? 1 : 0;
  const color = post.kind === 'tea' ? teaOf(post.by, dark) : CANDY[post.kind === 'plan' ? 'plan' : 'list'][shade];
  const params = album ? { s: 'album', x: album.id } : item ? { s: 'item', x: item.id } : { s: 'post', x: post.id };
  const day = post.date ? fromDateString(post.date).toLocaleDateString('en-US', { weekday: 'long' }) : '';
  const who = album ? `${post.by} added ${added.length} ${added.length === 1 ? 'photo' : 'photos'}` : item ? `${post.by} recommends` : post.kind === 'plan' ? day : post.by;
  const size = post.title.length > 40 ? 23 : post.title.length > 22 ? 28 : 38;
  return (
    <Squish button hint={`Opens it in ${bubble.name}`} onPress={() => router.push({ pathname: '/try', params: { id: bubble.id, ...params } })} style={[s.card, { backgroundColor: color }]}>
      {photo ? <Pic id={photo} style={StyleSheet.absoluteFill} /> : null}
      {photo ? <LinearGradient colors={['rgba(14,11,17,0.5)', 'rgba(14,11,17,0)', 'rgba(14,11,17,0.78)']} locations={[0, 0.42, 1]} pointerEvents="none" style={StyleSheet.absoluteFill} /> : null}
      <View style={s.line}><AnyBubble bubble={bubble} size={26} /><Text numberOfLines={1} style={[s.small, { color: ink, flex: 1 }]}>{bubble.name}</Text>{item ? <Text style={[s.score, { color: ink }]}>{(scoreOf(item) ?? 0).toFixed(1)}</Text> : null}</View>
      <View style={{ gap: 10, marginTop: 'auto' }}>
        <Text numberOfLines={5} style={[s.title, { color: ink, fontSize: size, lineHeight: size * 1.1 }]}>{post.title}</Text>
        {post.body && !photo ? <Text numberOfLines={3} style={[s.body, { color: ink }]}>{post.body}</Text> : null}
        <View style={s.line}><Who name={post.by} size={26} /><Text numberOfLines={1} style={[s.small, { color: ink, flex: 1 }]}>{who}</Text></View>
      </View>
    </Squish>
  );
}

const WIDE = 226;
const s = StyleSheet.create({
  strip: { flexGrow: 0, overflow: 'visible' },
  row: { gap: 12, paddingHorizontal: 16 },
  card: { backgroundColor: colors.card, borderRadius: 26, height: 280, overflow: 'hidden', padding: 16, width: WIDE },
  line: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  small: { fontSize: 15, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 21, opacity: 0.9 },
  score: { fontSize: 24, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -0.8 },
  title: { fontWeight: '800', letterSpacing: -0.9 },
});
