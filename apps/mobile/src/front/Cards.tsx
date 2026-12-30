// The four shapes a post can have. You should know which is which before reading a word.
import type { ReportTarget } from '@bubble/shared';
import { createContext, use } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatClock, fromDateString } from '@/events/rules';
import { Squish } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Pic, Tap, teaOf, Who, type Room } from './parts';
import { Quick, Rated, Score } from './Bubbles';
import { bare, needsHand, sortOf } from './read';
import { line, postMenu, Said, t, useGo } from './shared';
import { ago, answer, heart, help, ME, nameOf, names, rate, scoreOf, want, type Data, type Item, type Post } from './store';
import { pieces, tagMarks, type Tag } from './tags';

/** Opens the report form. The screen the cards are on holds it. */
export const Report = createContext<(target: ReportTarget) => void>(() => undefined);

/** A plan is a ticket: a date you can answer. */
export function Ticket({ post, room, full }: { post: Post; room: Room; full?: boolean }) {
  const moves = useGo();
  const { go } = moves;
  const report = use(Report);
  const day = fromDateString(post.date!);
  const word = (options: Intl.DateTimeFormatOptions) => day.toLocaleDateString('en-US', options).toUpperCase();
  const going = post.going.includes(ME);
  const unsure = post.unsure.includes(ME);
  return (
    <Squish disabled={full} onLongPress={() => postMenu(room.id, post, moves, report)} onPress={() => go({ s: 'post', x: post.id })} style={s.ticket}>
      <Paper />
      <View style={[s.date, s.sticker]}><Text style={[s.dow, s.dark]}>{word({ weekday: 'short' })}</Text><Text style={[s.num, s.dark]}>{day.getDate()}</Text><Text style={[s.dow, s.dark]}>{word({ month: 'short' })}</Text></View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={s.plan}>{post.title}</Text>
        <Text style={s.sub}>{[formatClock(post.time!), post.place, post.going.length > 0 && !full ? `${names(post.going)} ${post.going.length === 1 && !going ? 'is' : 'are'} in` : ''].filter(Boolean).join(' · ')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10 }}>
          <Tap icon={going ? 'checkmark' : undefined} label={going ? 'You’re in' : 'I’m in'} onPress={() => void answer(room.id, post, 'going')} quiet={unsure} veil />
          <Tap icon={unsure ? 'checkmark' : undefined} label="Not sure" onPress={() => void answer(room.id, post, 'unsure')} quiet={!unsure} veil />
        </View>
      </View>
    </Squish>
  );
}

/** Nothing was said besides the thing's own name, so the thing is the post. */
export const onlyThing = (post: Post, data: Data) => {
  const item = data.items.find((i) => i.id === post.itemId);
  return !!item && !post.asks && bare(item.title) === bare(post.title);
};

/** Tea is somebody talking: their words, huge, on their own color. */
export function Tea({ post, room, data, full }: { post: Post; room: Room; data: Data; full?: boolean }) {
  const moves = useGo();
  const { go } = moves;
  const report = use(Report);
  const on = colors.paperInk;
  const item = data.items.find((i) => i.id === post.itemId);
  const gave = item?.ratings.find((r) => r.by === post.by);
  const loved = post.loves.includes(ME);
  const others = post.tags.filter((tag) => tag.id !== post.by);
  const size = post.title.length > 60 ? 24 : post.title.length > 28 ? 30 : 38;
  return (
    <Pressable accessible={false} disabled={full} onLongPress={() => postMenu(room.id, post, moves, report)} onPress={() => go({ s: 'post', x: post.id })} style={[s.tea, { backgroundColor: teaOf(post.by) }]}>
      <View style={s.by}><Who id={post.by} size={30} /><Text style={[t.name, { color: on }]}>{nameOf(post.by)}</Text><Text style={[s.faint, { color: on }]}>{ago(post.at)}</Text></View>
      <Text style={[s.shout, { color: on, fontSize: size, lineHeight: size * 1.1 }]}><Named tags={post.tags} text={post.title} /></Text>
      {post.body ? <Text numberOfLines={full ? undefined : 4} style={[t.body, { color: on, opacity: 0.9 }]}><Named tags={post.tags} text={post.body} /></Text> : null}
      {post.photos.length > 0 ? <Photos ids={post.photos} /> : null}
      {item ? (
        <Pressable accessibilityHint="Shows what everyone thought" accessibilityRole="button" onPress={() => go({ s: 'item', x: item.id })} style={s.link}>
          <Icon name={sortOf(item.list).icon} size={21} color={on} />
          <View style={{ flex: 1, gap: 1 }}><Text numberOfLines={1} style={[t.name, { color: on }]}>{item.title}</Text>{item.list ? <Text numberOfLines={1} style={{ color: colors.onPaper, fontSize: 14 }}>{item.list}</Text> : null}</View>
          {gave && others.length === 0 ? <Rated n={gave.n} size={18} /> : null}
        </Pressable>
      ) : null}
      {item && gave && others.length > 0 ? <Together item={item} post={post} room={room} /> : null}
      {post.asks ? <Help post={post} room={room} talk={full ? undefined : () => go({ s: 'post', x: post.id })} /> : null}
      <View style={[s.by, { gap: 18, paddingTop: 6 }]}>
        <Pressable accessibilityLabel={loved ? 'Take back your heart' : 'Heart'} accessibilityRole="button" hitSlop={10} onPress={() => void heart(room.id, post)} style={s.act}><Icon name={loved ? 'heart.fill' : 'heart'} size={20} color={on} /><Text style={[s.count, { color: on }]}>{post.loves.length || ''}</Text></Pressable>
        <View style={s.act}><Icon name="bubble.left" size={19} color={on} /><Text style={[s.count, { color: on }]}>{post.replies.length || ''}</Text></View>
        {!full && post.replies.length > 0 ? <Text numberOfLines={1} style={[t.said, { color: on, flex: 1, opacity: 0.9 }]}><Text style={{ fontWeight: '700' }}>{nameOf(post.replies.at(-1)!.by)}</Text>  {post.replies.at(-1)!.text}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Words with the people in them underlined. Each opens that person. */
function Named({ text, tags }: { text: string; tags: Tag[] }) {
  const { person } = useGo();
  return pieces(text, tagMarks(text, tags)).map(({ text: part, what: id }, i) => (id ? <Text accessibilityRole="link" key={i} onPress={id === ME ? undefined : () => person(id)} style={s.named}>{part}</Text> : part));
}

/** What everyone in a rated post gave it. If you are in it and haven't said, it asks you first. */
function Together({ item, post, room }: { item: Item; post: Post; room: Room }) {
  const all = [post.by, ...post.tags.map((tag) => tag.id).filter((id) => id !== post.by)];
  const gave = (id: string) => item.ratings.find((r) => r.by === id);
  if (post.by !== ME && all.includes(ME) && !gave(ME)) {
    return <View style={{ gap: 12, paddingVertical: 4 }}><Text style={[t.name, { color: colors.paperInk, textAlign: 'center' }]}>Your turn. How was it?</Text><Quick onPick={(n) => void rate(room.id, item.id, n, '')} /></View>;
  }
  return (
    <View style={{ gap: 10 }}>
      {all.map((id) => {
        const n = gave(id)?.n;
        return (
          <View key={id} style={[s.by, { minHeight: 30 }, n === undefined && { opacity: 0.6 }]}>
            <Who id={id} size={28} /><Text numberOfLines={1} style={[t.name, { color: colors.paperInk, flex: 1 }]}>{nameOf(id)}</Text>
            {n === undefined ? <Text style={s.sub}>hasn’t said yet</Text> : <Score color={colors.paperInk} n={n} size={20} />}
          </View>
        );
      })}
    </View>
  );
}

/** Under a post that asks: one tap to help, or to answer, and who already has. */
function Help({ post, room, talk }: { post: Post; room: Room; /** Opens the post to write an answer. Missing when it is already open. */ talk?(): void }) {
  const on = post.helpers.includes(ME);
  const others = post.helpers.filter((id) => id !== ME);
  const hand = needsHand(`${post.title} ${post.body}`);
  const who = others.length > 0 ? `${names(others)} can${on ? ' too' : ' help'}` : '';
  if (post.by === ME) return <Text style={s.sub}>{who || (hand ? 'Nobody has offered yet' : 'You asked everyone')}</Text>;
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
      {hand || on ? <Tap icon={on ? 'checkmark' : undefined} label={on ? 'You’re helping' : 'I can help'} onPress={() => void help(room.id, post)} veil /> : talk ? <Tap label="Answer" onPress={talk} veil /> : null}
      {who ? <Text numberOfLines={1} style={[s.sub, { flex: 1 }]}>{who}</Text> : null}
    </View>
  );
}

/** A rec is a thing, not a person talking: its picture, its name, its score, and what you can do about it. */
export function Rec({ post, room, data }: { post: Post; room: Room; data: Data }) {
  const moves = useGo();
  const { go } = moves;
  const report = use(Report);
  const item = data.items.find((i) => i.id === post.itemId);
  if (!item) return null;
  const photo = post.photos[0] ?? item.photo;
  const mine = item.ratings.find((r) => r.by === ME);
  const wanted = item.want.includes(ME);
  const open = (k?: string) => go({ s: 'item', x: item.id, k });
  return (
    <Pressable accessible={false} onLongPress={() => postMenu(room.id, post, moves, report)} onPress={() => open()} style={s.rec}>
      {photo ? <Pic id={photo} style={{ height: 210, width: '100%' }} /> : null}
      <View style={{ gap: 12, padding: 18 }}>
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 14 }}>
          <View style={{ flex: 1, gap: 5 }}>
            <View style={[s.by, { gap: 6 }]}><Icon name={sortOf(item.list).icon} size={15} /><Text style={t.when}>{item.list || 'On no list'}</Text></View>
            <Text style={s.title}>{item.title}</Text>
          </View>
          <Score n={scoreOf(item)} size={36} />
        </View>
        <Said reply={{ id: '', by: post.by, text: post.body || 'rated this' }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tap icon={mine ? 'checkmark' : undefined} label={mine ? `You gave it ${mine.n} of 5` : sortOf(item.list).done} onPress={() => open('rate')} quiet wide />
          {mine ? null : <Tap icon={wanted ? 'bookmark.fill' : 'bookmark'} label={wanted ? 'Saved' : 'Want to'} onPress={() => void want(room.id, item)} quiet wide />}
        </View>
      </View>
    </Pressable>
  );
}

export function Photos({ ids }: { ids: string[] }) {
  const [a, b, c] = ids;
  const more = ids.length - 3;
  return (
    <View style={{ borderRadius: 20, flexDirection: 'row', gap: 4, height: 210, overflow: 'hidden' }}>
      <Pic id={a!} style={{ flex: 1.3 }} />
      {b ? (
        <View style={{ flex: 1, gap: 4 }}>
          <Pic id={b} style={{ flex: 1 }} />
          {c ? <View style={{ flex: 1 }}><Pic id={c} style={{ flex: 1 }} />{more > 0 ? <View style={s.more}><Text style={s.moreText}>+{more}</Text></View> : null}</View> : null}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  ticket: { borderRadius: 26, flexDirection: 'row', gap: 18, overflow: 'hidden', padding: 18 },
  date: { alignItems: 'center', justifyContent: 'center', width: 50 },
  sticker: { alignSelf: 'center', backgroundColor: '#ffffff', borderRadius: 18, height: 96, transform: [{ rotate: '-7deg' }], width: 68 },
  dark: { color: '#17131b' },
  dow: { color: colors.onPaper, fontSize: 13, fontWeight: '700', letterSpacing: 0.6 },
  num: { color: colors.paperInk, fontSize: 42, fontWeight: '700', letterSpacing: -1.5, lineHeight: 46 },
  plan: { color: colors.paperInk, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: colors.onPaper, fontSize: 14, lineHeight: 19 },
  by: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  faint: { fontSize: 14, opacity: 0.75 },
  tea: { borderRadius: 26, gap: 12, overflow: 'hidden', padding: 18 },
  shout: { fontWeight: '800', letterSpacing: -1.1 },
  named: { textDecorationColor: 'rgba(23,19,27,0.4)', textDecorationLine: 'underline' },
  act: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  count: { fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  rec: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 26, borderWidth: line, overflow: 'hidden' },
  title: { color: colors.ink, fontSize: 23, fontWeight: '700', letterSpacing: -0.5 },
  link: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.55)', borderRadius: 18, flexDirection: 'row', gap: 11, minHeight: 56, paddingHorizontal: 14, paddingVertical: 9 },
  more: { ...StyleSheet.absoluteFill, alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.5)', justifyContent: 'center' },
  moreText: { color: '#fff', fontSize: 22, fontWeight: '700' },
});
