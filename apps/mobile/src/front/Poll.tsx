// A poll: the question, and one row for each choice that fills up as people pick it.
import { use } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Named, Report } from './Cards';
import { FlavorPill } from './Line';
import { flavorOf } from './flavor';
import { Reacts } from './Reacts';
import { Who, type Room } from './parts';
import { ago, ME, nameOf, vote, type Post } from './store';
import { postMenu, t, useGo } from './shared';

const POLL = flavorOf('Best pizza in town');

export function PollCard({ post, room, full }: { post: Post; room: Room; full?: boolean }) {
  const moves = useGo();
  const { go } = moves;
  const report = use(Report);
  const options = post.poll?.options ?? [];
  const total = options.reduce((sum, o) => sum + o.votes.length, 0);
  const mine = options.find((o) => o.votes.includes(ME))?.id;
  const open = () => go({ s: 'post', x: post.id });
  return (
    <Pressable accessible={false} disabled={full} onLongPress={() => postMenu(room.id, post, moves, report)} onPress={open} style={s.card}>
      <View style={s.head}>
        <Who id={post.by} size={30} />
        <Text numberOfLines={1} style={[t.name, { flex: 1 }]}>{nameOf(post.by)} <Text style={s.when}>{ago(post.at)}</Text></Text>
        <FlavorPill flavor={POLL} />
      </View>
      <Text style={s.question}><Named tags={post.tags} text={post.title} /></Text>
      {post.body ? <Text style={t.body}><Named tags={post.tags} text={post.body} /></Text> : null}
      <View style={{ gap: 8 }}>
        {options.map((o) => {
          const share = total === 0 ? 0 : o.votes.length / total;
          const chosen = mine === o.id;
          return (
            <Pressable accessibilityLabel={`${o.text}, ${o.votes.length} ${o.votes.length === 1 ? 'vote' : 'votes'}${chosen ? ', your vote' : ''}`} accessibilityRole="button" accessibilityState={{ selected: chosen }} key={o.id} onPress={() => void vote(room.id, post, o.id)} style={[s.option, chosen && { borderColor: POLL.ink }]}>
              <View style={[s.fill, { backgroundColor: chosen ? '#a6e3ea' : POLL.wash, width: `${Math.round(share * 100)}%` }]} />
              <Icon name={chosen ? 'checkmark.circle.fill' : 'circle'} size={20} color={chosen ? POLL.ink : colors.quiet} />
              <Text numberOfLines={2} style={[s.optionText, chosen && { fontWeight: '800' }]}>{o.text}</Text>
              <View style={{ flexDirection: 'row', marginRight: 4 }}>{o.votes.slice(0, 3).map((id, i) => <View key={id} style={{ marginLeft: i ? -8 : 0 }}><Who id={id} size={22} /></View>)}</View>
              <Text style={s.count}>{o.votes.length}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={s.total}>{total === 0 ? 'No votes yet' : `${total} ${total === 1 ? 'vote' : 'votes'}`}</Text>
      <Reacts on={POLL.ink} onReplies={full ? undefined : open} post={post} room={room.id} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: POLL.wash, borderRadius: 26, borderWidth: 2, gap: 12, padding: 16 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  when: { color: colors.quiet, fontSize: 14, fontWeight: '400' },
  question: { color: colors.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.7, lineHeight: 29 },
  option: { alignItems: 'center', borderColor: 'transparent', borderRadius: 16, borderWidth: 2, flexDirection: 'row', gap: 10, minHeight: 50, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8 },
  fill: { bottom: 0, left: 0, position: 'absolute', top: 0 },
  optionText: { color: colors.paperInk, flex: 1, fontSize: 17, fontWeight: '600' },
  count: { color: colors.paperInk, fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '700', minWidth: 16, textAlign: 'right' },
  total: { color: colors.quiet, fontSize: 14 },
});
