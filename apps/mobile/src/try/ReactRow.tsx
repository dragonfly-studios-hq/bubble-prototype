// TRIAL: what you can do with a post without opening it: heart it, see its replies, or react with the + .
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ColorValue } from 'react-native';
import { ReactionSheet } from '@/chat/ReactionSheet';
import { Sticker } from '@/chat/Sticker';
import { reactionChips } from '@/chat/words';
import { Icon } from '@/ui/Icon';
import { reactionsGiven, summaryOf } from './react';
import { editPost, ME, react, toggle, type Post } from './store';

type Props = {
  post: Post;
  room: string;
  /** The colour of the icons and numbers, to read on whatever the card is made of. */
  on: ColorValue;
};

export function ReactRow({ post, room, on }: Props) {
  const [open, setOpen] = useState(false);
  const loved = post.loves.includes(ME);
  const chips = reactionChips(summaryOf(post.reacts, ME));
  return (
    <View style={s.row}>
      <Pressable accessibilityLabel={loved ? 'Take back your heart' : 'Heart'} accessibilityRole="button" hitSlop={10} onPress={() => editPost(room, post.id, (p) => ({ ...p, loves: toggle(p.loves) }))} style={s.act}>
        <Icon name={loved ? 'heart.fill' : 'heart'} size={20} color={on} />
        <Text style={[s.count, { color: on }]}>{post.loves.length || ''}</Text>
      </Pressable>
      <View accessibilityLabel={`${post.replies.length} replies`} style={s.act}>
        <Icon name="bubble.left" size={19} color={on} />
        <Text style={[s.count, { color: on }]}>{post.replies.length || ''}</Text>
      </View>
      {chips.map((chip) => (
        <Pressable key={chip.key} accessibilityRole="button" accessibilityLabel={`${chip.label}, ${chip.count}${chip.mine ? ', you reacted' : ''}`} hitSlop={4} onPress={() => react(room, post.id, chip.key, !chip.mine)}>
          {chip.word ? (
            <View style={s.chip}>
              <Sticker word={chip.word} size="chip" chosen={chip.mine} />
              {chip.count > 1 ? <Text style={[s.count, { color: on }]}>{chip.count}</Text> : null}
            </View>
          ) : (
            <View style={[s.pill, chip.mine && { borderColor: on, borderWidth: 1.5 }]}>
              <Text style={s.emoji}>{chip.text}</Text>
              <Text style={[s.count, { color: on }]}>{chip.count}</Text>
            </View>
          )}
        </Pressable>
      ))}
      <Pressable accessibilityLabel="Add a reaction" accessibilityRole="button" hitSlop={8} onPress={() => setOpen(true)} style={[s.add, { borderColor: on }]}>
        <Icon name="plus" size={15} color={on} />
      </Pressable>
      <ReactionSheet visible={open} mine={reactionsGiven(post.reacts, ME)} onClose={() => setOpen(false)} onReact={(key, now) => react(room, post.id, key, now)} heading={post.title} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingTop: 6 },
  act: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  count: { fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  chip: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  pill: { alignItems: 'center', backgroundColor: 'rgba(128,128,128,0.22)', borderRadius: 14, flexDirection: 'row', gap: 4, height: 28, paddingHorizontal: 9 },
  emoji: { fontSize: 15 },
  add: { alignItems: 'center', borderRadius: 14, borderWidth: 1.5, height: 28, justifyContent: 'center', opacity: 0.8, width: 28 },
});
