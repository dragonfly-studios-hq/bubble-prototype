// Most posts are just somebody talking: their words on the page, with a little color that says what kind of post it is.
import { use } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Rated } from './Bubbles';
import { Help, Named, onlyThing, Photos, Report, Together } from './Cards';
import { flavorOf, type Flavor } from './flavor';
import { Reacts } from './Reacts';
import { needsHand, sortOf } from './read';
import { postMenu, t, useGo } from './shared';
import { ago, ME, nameOf, type Data, type Post } from './store';
import { Who, type Room } from './parts';

/** What the post is, as a small colored label. */
export function FlavorPill({ flavor, big }: { flavor: Pick<Flavor, 'icon' | 'label' | 'ink' | 'wash'>; big?: boolean }) {
  return (
    <View style={[s.pill, { backgroundColor: flavor.wash }, big && s.pillBig]}>
      <Icon name={flavor.icon} size={big ? 17 : 14} color={flavor.ink} />
      <Text style={[s.pillText, { color: flavor.ink }, big && { fontSize: 15 }]}>{flavor.label}</Text>
    </View>
  );
}

/** What kind of post this is: read from its words, or from the list it was put on. */
export function postFlavor(post: Post, data: Data): Flavor {
  const words = [post.title, post.body].filter(Boolean).join(' ');
  const base = flavorOf(words, post.photos.length);
  const item = data.items.find((i) => i.id === post.itemId);
  if (base.kind === 'plain' && post.asks) return flavorOf(needsHand(words) ? 'I need a hand' : `${words}?`, post.photos.length);
  if (item && (base.kind === 'plain' || base.kind === 'moment')) return { ...base, kind: 'action', icon: sortOf(item.list).icon, label: item.list || 'Rated', ink: '#a15c00', wash: '#ffeec2' };
  return base;
}

/** Cards are for plans, polls, throwbacks and celebrations. Everything else is a line. */
export const isLine = (post: Post, data: Data) => post.kind !== 'plan' && !post.poll && postFlavor(post, data).kind !== 'celebrate';

export function Line({ post, room, data, full }: { post: Post; room: Room; data: Data; full?: boolean }) {
  const moves = useGo();
  const { go } = moves;
  const report = use(Report);
  const flavor = postFlavor(post, data);
  const item = data.items.find((i) => i.id === post.itemId);
  const gave = item?.ratings.find((r) => r.by === post.by);
  const only = onlyThing(post, data);
  const open = () => go({ s: 'post', x: post.id });
  const size = post.title.length > 90 ? 18 : post.title.length > 48 ? 21 : 25;
  return (
    <Pressable accessible={false} disabled={full} onLongPress={() => postMenu(room.id, post, moves, report)} onPress={open} style={[s.line, full && { borderBottomWidth: 0 }]}>
      <View style={s.head}>
        <Who id={post.by} size={34} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={t.name}>{nameOf(post.by)} <Text style={s.when}>{ago(post.at)}</Text></Text>
        </View>
        <FlavorPill flavor={flavor} />
      </View>
      {only ? null : <Text style={[s.words, { fontSize: size, lineHeight: size * 1.22 }]}><Named tags={post.tags} text={post.title} /></Text>}
      {post.body ? <Text numberOfLines={full ? undefined : 4} style={s.more}><Named tags={post.tags} text={post.body} /></Text> : null}
      {flavor.kind === 'action' && flavor.subject && !only ? <View style={s.subject}><Icon name={flavor.icon} size={15} color={flavor.ink} /><Text numberOfLines={1} style={[s.subjectText, { color: flavor.ink }]}>{flavor.subject}</Text></View> : null}
      {post.photos.length > 0 ? <Photos ids={post.photos} /> : null}
      {item ? (
        <Pressable accessibilityHint="Shows what everyone thought" accessibilityRole="button" onPress={() => go({ s: 'item', x: item.id })} style={[s.thing, { backgroundColor: flavor.wash }]}>
          <Icon name={sortOf(item.list).icon} size={22} color={flavor.ink} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text numberOfLines={1} style={[s.thingName, { color: colors.paperInk }]}>{item.title}</Text>
            {item.list ? <Text numberOfLines={1} style={[s.thingList, { color: flavor.ink }]}>{item.list}</Text> : null}
          </View>
          {gave ? <Rated n={gave.n} size={17} /> : null}
        </Pressable>
      ) : null}
      {item && gave && post.tags.some((tag) => tag.id !== post.by) ? <Together item={item} post={post} room={room} /> : null}
      {post.asks ? <Help post={post} room={room} talk={full ? undefined : open} /> : null}
      {flavor.kind === 'question' && !post.asks && post.by !== ME && !full ? (
        <Pressable accessibilityRole="button" onPress={open} style={[s.ask, { backgroundColor: flavor.wash }]}>
          <Icon name={flavor.asksRec ? 'star.bubble.fill' : 'text.bubble.fill'} size={16} color={flavor.ink} />
          <Text style={[s.askText, { color: flavor.ink }]}>{flavor.asksRec ? 'Recommend something' : 'Answer'}</Text>
        </Pressable>
      ) : null}
      <Reacts on={flavor.ink} onReplies={full ? undefined : open} post={post} room={room.id}>
        {!full && post.replies.length > 0 ? <Text numberOfLines={1} style={[t.said, { color: colors.quiet, flexShrink: 1 }]}><Text style={{ fontWeight: '700' }}>{nameOf(post.replies.at(-1)!.by)}</Text>  {post.replies.at(-1)!.text}</Text> : null}
      </Reacts>
    </Pressable>
  );
}

const s = StyleSheet.create({
  line: { borderBottomColor: colors.edge, borderBottomWidth: StyleSheet.hairlineWidth, gap: 10, paddingBottom: 16, paddingHorizontal: 6, paddingTop: 6 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  when: { color: colors.quiet, fontSize: 14, fontWeight: '400' },
  pill: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 5, height: 28, paddingHorizontal: 10 },
  pillBig: { borderRadius: 18, gap: 7, height: 36, paddingHorizontal: 14 },
  pillText: { fontSize: 13, fontWeight: '700' },
  words: { color: colors.ink, fontWeight: '700', letterSpacing: -0.6 },
  more: { color: colors.ink, fontSize: 17, lineHeight: 23 },
  subject: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  subjectText: { flexShrink: 1, fontSize: 15, fontWeight: '700' },
  thing: { alignItems: 'center', borderRadius: 18, flexDirection: 'row', gap: 11, minHeight: 56, paddingHorizontal: 14, paddingVertical: 9 },
  thingName: { fontSize: 17, fontWeight: '700' },
  thingList: { fontSize: 13, fontWeight: '600' },
  ask: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: 19, flexDirection: 'row', gap: 7, height: 38, paddingHorizontal: 14 },
  askText: { fontSize: 15, fontWeight: '700' },
});
