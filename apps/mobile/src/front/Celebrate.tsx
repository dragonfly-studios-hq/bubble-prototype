// Congratulations, birthdays and holidays get a card of their own, with a sticker or a cover.
import { use } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';
import { Named, Photos, Report } from './Cards';
import { coverFor, coverNamed, type Flavor } from './flavor';
import { FlavorPill } from './Line';
import { Reacts } from './Reacts';
import { Who, type Room } from './parts';
import { postMenu, useGo } from './shared';
import { ago, nameOf, type Post } from './store';

/** The cover a celebration wears: the one picked, or one that fits its occasion. */
export const wearing = (post: Post, flavor: Flavor) => coverFor(post.flair?.cover) ?? coverFor(coverNamed(flavor.label))!;

export function Celebrate({ post, room, flavor, full }: { post: Post; room: Room; flavor: Flavor; full?: boolean }) {
  const moves = useGo();
  const { go } = moves;
  const report = use(Report);
  const cover = wearing(post, flavor);
  const sticker = post.flair?.sticker ?? cover.emoji;
  const open = () => go({ s: 'post', x: post.id });
  return (
    <Pressable accessible={false} disabled={full} onLongPress={() => postMenu(room.id, post, moves, report)} onPress={open} style={[s.card, { backgroundColor: cover.wash }]}>
      <Text accessible={false} style={s.far}>{cover.emoji}</Text>
      <Text accessible={false} style={s.near}>{cover.emoji}</Text>
      <View style={s.head}>
        <Who id={post.by} size={30} />
        <Text numberOfLines={1} style={[s.name, { flex: 1 }]}>{nameOf(post.by)} <Text style={s.when}>{ago(post.at)}</Text></Text>
        <FlavorPill flavor={{ ...flavor, wash: '#ffffffcc', ink: cover.ink }} />
      </View>
      <View style={s.body}>
        <Text accessibilityLabel="Sticker" style={s.sticker}>{sticker}</Text>
        <Text style={[s.words, { color: cover.ink }]}><Named tags={post.tags} text={post.title} /></Text>
      </View>
      {post.body ? <Text style={[s.more, { color: cover.ink }]}><Named tags={post.tags} text={post.body} /></Text> : null}
      {post.photos.length > 0 ? <Photos ids={post.photos} /> : null}
      <Reacts on={cover.ink} onReplies={full ? undefined : open} post={post} room={room.id} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 28, gap: 12, overflow: 'hidden', padding: 18 },
  far: { fontSize: 120, opacity: 0.16, position: 'absolute', right: -14, top: -20, transform: [{ rotate: '14deg' }] },
  near: { bottom: -18, fontSize: 70, left: -6, opacity: 0.12, position: 'absolute', transform: [{ rotate: '-12deg' }] },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  name: { color: colors.paperInk, fontSize: 16, fontWeight: '700' },
  when: { color: colors.onPaper, fontSize: 14, fontWeight: '400' },
  body: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  sticker: { fontSize: 54, transform: [{ rotate: '-8deg' }] },
  words: { flex: 1, fontSize: 28, fontWeight: '800', letterSpacing: -0.9, lineHeight: 33 },
  more: { fontSize: 17, lineHeight: 23 },
});
