// TRIAL: the four shapes a post can have. You should know which is which before reading a word.
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { formatClock, fromDateString } from '@/events/rules';
import { Pops, Squish, useCardLook } from '@/looks/cardLook';
import { Paper } from '@/looks/Paper';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { activityByKey, activityOf } from './activity';
import { lookOf } from './plan';
import { Pic, Tap, teaOf, Who, type Room } from './parts';
import { share } from './poll';
import { sortOf } from './read';
import { ReactRow } from './ReactRow';
import { line, postMenu, Said, t, useGo } from './shared';
import { StarRow } from './Stars';
import { ago, editItem, editPost, ME, names, scoreOf, toggle, vote, type Data, type Post } from './store';

/** A plan is a ticket: a date you can answer. */
export function Ticket({ post, room, full }: { post: Post; room: Room; full?: boolean }) {
  const { go } = useGo();
  const day = fromDateString(post.date!);
  const word = (options: Intl.DateTimeFormatOptions) => day.toLocaleDateString('en-US', options).toUpperCase();
  const candy = useCardLook() === 'candy';
  const going = post.going.includes(ME);
  const unsure = post.unsure.includes(ME);
  const open = post.slots && post.places ? 'Time and place up for a vote' : post.slots ? 'Time up for a vote' : post.places ? 'Place up for a vote' : '';
  const answer = (key: 'going' | 'unsure') => editPost(room.id, post.id, (p) => { const on = !p[key].includes(ME); return { ...p, going: toggle(p.going, key === 'going' && on), unsure: toggle(p.unsure, key === 'unsure' && on) }; });
  return (
    <Squish disabled={full} onLongPress={() => postMenu(room.id, post, go)} onPress={() => go({ s: 'post', x: post.id })} style={s.ticketBox}>
      <Paper bubble={room} />
      {post.cover ? <Cover cover={post.cover} /> : null}
      <View style={s.ticket}>
      <View style={[s.date, candy && s.sticker]}><Text style={[s.dow, candy && s.dark]}>{word({ weekday: 'short' })}</Text><Text style={[s.num, candy && s.dark]}>{day.getDate()}</Text><Text style={[s.dow, candy && s.dark]}>{word({ month: 'short' })}</Text></View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={s.plan}>{post.title}</Text>
        <Text style={s.sub}>{[post.slots ? '' : formatClock(post.time!), post.place, open, post.going.length > 0 && !full ? `${names(post.going)} ${post.going.length === 1 && !going ? 'is' : 'are'} in` : ''].filter(Boolean).join(' · ')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10 }}>
          <Tap icon={going ? 'checkmark' : undefined} label={going ? 'You’re in' : 'I’m in'} onPress={() => answer('going')} quiet={unsure} veil />
          <Tap icon={unsure ? 'checkmark' : undefined} label="Not sure" onPress={() => answer('unsure')} quiet={!unsure} veil />
        </View>
        <ReactRow post={post} room={room.id} on={colors.onPaper} />
      </View>
      </View>
      <Pops seed={post.id} />
    </Squish>
  );
}

/** What a plan wears across its top: one of the looks, or a photo. */
function Cover({ cover }: { cover: string }) {
  const look = lookOf(cover);
  if (look) return <LinearGradient colors={look.colors} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={s.cover}><Icon name={look.icon} size={40} color="#ffffffd9" /></LinearGradient>;
  return <Pic id={cover} style={s.cover} />;
}

/** Tea is somebody talking: their words, huge, on their own color. */
export function Tea({ post, room, full }: { post: Post; room: Room; full?: boolean }) {
  const { go } = useGo();
  const dark = useColorScheme() === 'dark';
  const candy = useCardLook() === 'candy';
  const on = candy ? (dark ? '#ffffff' : '#17131b') : room.theme.onMine;
  const size = post.title.length > 60 ? 24 : post.title.length > 28 ? 30 : 38;
  const doing = activityByKey(post.activity) ?? activityOf(post.title, post.body);
  return (
    <Pressable accessible={false} disabled={full} onLongPress={() => postMenu(room.id, post, go)} onPress={() => go({ s: 'post', x: post.id })} style={[s.tea, { backgroundColor: candy ? teaOf(post.by, dark) : room.theme.mine }]}>
      {!candy && on === '#ffffff' ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,11,17,0.26)' }]} /> : null}
      <View style={s.by}><Who name={post.by} size={30} /><Text style={[t.name, { color: on }]}>{post.by}</Text><Text style={[s.faint, { color: on, flex: 1 }]}>{ago(post.at)}</Text>{doing ? <Icon name={doing.icon} size={22} color={on} /> : null}</View>
      <Text style={[s.shout, { color: on, fontSize: size, lineHeight: size * 1.1 }]}>{post.title}</Text>
      {post.body ? <Text numberOfLines={full ? undefined : 4} style={[t.body, { color: on, opacity: 0.9 }]}>{post.body}</Text> : null}
      {post.stars ? <StarRow n={post.stars} on={on} /> : null}
      {post.photos.length > 0 ? <Photos ids={post.photos} /> : null}
      <ReactRow post={post} room={room.id} on={on} />
    </Pressable>
  );
}

/** A poll is a question the bubble answers by tapping. Bars show how it is going. */
export function Poll({ post, room, full }: { post: Post; room: Room; full?: boolean }) {
  const { go } = useGo();
  const dark = useColorScheme() === 'dark';
  const candy = useCardLook() === 'candy';
  const on = candy ? (dark ? '#ffffff' : '#17131b') : room.theme.onMine;
  const options = post.options ?? [];
  const size = post.title.length > 60 ? 22 : 28;
  return (
    <Pressable accessible={false} disabled={full} onLongPress={() => postMenu(room.id, post, go)} onPress={() => go({ s: 'post', x: post.id })} style={[s.tea, { backgroundColor: candy ? teaOf(post.by, dark) : room.theme.mine }]}>
      {!candy && on === '#ffffff' ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,11,17,0.26)' }]} /> : null}
      <View style={s.by}><Who name={post.by} size={30} /><Text style={[t.name, { color: on }]}>{post.by}</Text><Text style={[s.faint, { color: on, flex: 1 }]}>{ago(post.at)}</Text><Icon name="chart.bar" size={22} color={on} /></View>
      <Text style={[s.shout, { color: on, fontSize: size, lineHeight: size * 1.15 }]}>{post.title}</Text>
      <View style={{ gap: 8 }}>
        {options.map((o) => {
          const mine = o.votes.includes(ME);
          return (
            <Pressable accessibilityLabel={`${o.text}, ${o.votes.length} ${o.votes.length === 1 ? 'vote' : 'votes'}`} accessibilityRole="button" accessibilityState={{ selected: mine }} key={o.id} onPress={() => vote(room.id, post.id, o.id)} style={[s.choice, { borderColor: on }]}>
              <View pointerEvents="none" style={StyleSheet.absoluteFill}><View style={{ backgroundColor: on, height: '100%', opacity: 0.22, width: `${Math.round(share(options, o.id) * 100)}%` }} /></View>
              <Text style={[t.body, { color: on, flex: 1, fontWeight: mine ? '700' : '500' }]}>{o.text}</Text>
              {mine ? <Icon name="checkmark" size={16} color={on} /> : null}
              <Text style={[t.body, { color: on, minWidth: 18, textAlign: 'right' }]}>{o.votes.length || ''}</Text>
            </Pressable>
          );
        })}
      </View>
      <ReactRow post={post} room={room.id} on={on} />
    </Pressable>
  );
}

/** A rec is a thing, not a person talking: its picture, its name, its score, and what you can do about it. */
export function Rec({ post, room, data }: { post: Post; room: Room; data: Data }) {
  const { go } = useGo();
  const item = data.items.find((i) => i.id === post.itemId);
  if (!item) return null;
  const photo = post.photos[0] ?? item.photo;
  const mine = item.ratings.find((r) => r.by === ME);
  const wanted = item.want.includes(ME);
  const open = (k?: string) => go({ s: 'item', x: item.id, k });
  return (
    <Pressable accessible={false} onLongPress={() => postMenu(room.id, post, go)} onPress={() => open()} style={s.rec}>
      {photo ? <Pic id={photo} style={{ height: 210, width: '100%' }} /> : null}
      <View style={{ gap: 12, padding: 18 }}>
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 14 }}>
          <View style={{ flex: 1, gap: 5 }}>
            <View style={[s.by, { gap: 6 }]}><Icon name={sortOf(item.list).icon} size={15} /><Text style={t.when}>{item.list}</Text></View>
            <Text style={s.title}>{item.title}</Text>
          </View>
          <Text style={s.points}>{(scoreOf(item) ?? 0).toFixed(1)}</Text>
        </View>
        <Said reply={{ id: '', by: post.by, text: post.body || 'recommends this' }} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tap icon={mine ? 'checkmark' : undefined} label={mine ? `You gave it ${mine.n.toFixed(1)}` : sortOf(item.list).done} onPress={() => open('rate')} quiet wide />
          {mine ? null : <Tap icon={wanted ? 'bookmark.fill' : 'bookmark'} label={wanted ? 'Saved' : 'Want to'} onPress={() => editItem(room.id, item.id, (i) => ({ ...i, want: toggle(i.want) }))} quiet wide />}
        </View>
        <ReactRow post={post} room={room.id} on={colors.quiet} />
      </View>
    </Pressable>
  );
}

/** New photos: the pictures are the post. */
export function News({ post, data }: { post: Post; data: Data }) {
  const { go } = useGo();
  const album = data.albums.find((a) => a.id === post.albumId);
  if (!album || album.photos.length === 0) return null;
  const added = album.photos.filter((p) => p.by === post.by);
  if (added.length === 0) return null;
  return (
    <Pressable onPress={() => go({ s: 'album', x: album.id })} style={{ gap: 10, paddingVertical: 6 }}>
      <Photos ids={added.map((p) => p.src)} />
      <View style={[s.by, { paddingHorizontal: 6 }]}><Who name={post.by} size={24} /><Text style={t.said}><Text style={{ fontWeight: '700' }}>{post.by}</Text> added {added.length} {added.length === 1 ? 'photo' : 'photos'} to <Text style={{ fontWeight: '700' }}>{album.title}</Text></Text><Text style={t.when}>{ago(post.at)}</Text></View>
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
  ticketBox: { borderRadius: 26, overflow: 'hidden' },
  cover: { alignItems: 'center', height: 96, justifyContent: 'center', width: '100%' },
  ticket: { flexDirection: 'row', gap: 18, padding: 18 },
  date: { alignItems: 'center', justifyContent: 'center', width: 50 },
  sticker: { alignSelf: 'center', backgroundColor: '#ffffff', borderRadius: 18, height: 96, transform: [{ rotate: '-7deg' }], width: 68 },
  dark: { color: '#17131b' },
  dow: { color: colors.onPaper, fontSize: 13, fontWeight: '700', letterSpacing: 0.6 },
  num: { color: colors.ink, fontSize: 42, fontWeight: '700', letterSpacing: -1.5, lineHeight: 46 },
  plan: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  sub: { color: colors.onPaper, fontSize: 14, lineHeight: 19 },
  by: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  faint: { fontSize: 14, opacity: 0.75 },
  tea: { borderRadius: 26, gap: 12, overflow: 'hidden', padding: 18 },
  choice: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, minHeight: 44, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 10 },
  shout: { fontWeight: '800', letterSpacing: -1.1 },
  act: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  count: { fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  rec: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 26, borderWidth: line, overflow: 'hidden' },
  title: { color: colors.ink, fontSize: 23, fontWeight: '700', letterSpacing: -0.5 },
  points: { color: colors.ink, fontSize: 40, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -1.6, lineHeight: 46 },
  more: { ...StyleSheet.absoluteFill, alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.5)', justifyContent: 'center' },
  moreText: { color: '#fff', fontSize: 22, fontWeight: '700' },
});
