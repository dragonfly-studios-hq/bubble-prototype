// What you can do with a post without opening it: heart it, see its replies, or give any other reaction.
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ColorValue } from 'react-native';
import { ReactionSheet } from '@/chat/ReactionSheet';
import { Sticker } from '@/chat/Sticker';
import { reactionChips } from '@/chat/words';
import { Icon } from '@/ui/Icon';
import { given, summaryOf } from './react';
import { heart, ME, react, type Post } from './store';

type Props = {
  post: Post;
  room: string;
  /** The color of the icons and numbers, to read on whatever the card is made of. */
  on: ColorValue;
  /** Opens the post to its replies. Missing when it is already open. */
  onReplies?(): void;
  /** What the last person said. Goes beside the row, or under it once there are reactions to show. */
  children?: ReactNode;
};

export function Reacts({ post, room, on, onReplies, children }: Props) {
  const [open, setOpen] = useState(false);
  const loved = post.loves.includes(ME);
  const chips = reactionChips(summaryOf(post.reacts, ME));
  return (
    <View style={{ gap: 10, paddingTop: 6 }}>
      <View style={s.row}>
        <Pressable accessibilityLabel={loved ? 'Take back your heart' : 'Heart'} accessibilityRole="button" hitSlop={10} onPress={() => void heart(room, post)} style={s.act}>
          <Icon name={loved ? 'heart.fill' : 'heart'} size={20} color={on} />
          <Text style={[s.count, { color: on }]}>{post.loves.length || ''}</Text>
        </Pressable>
        <Pressable accessibilityLabel={post.replies.length === 1 ? '1 reply' : `${post.replies.length} replies`} accessibilityRole="button" disabled={!onReplies} hitSlop={10} onPress={onReplies} style={s.act}>
          <Icon name="bubble.left" size={19} color={on} />
          <Text style={[s.count, { color: on }]}>{post.replies.length || ''}</Text>
        </Pressable>
        <Pressable accessibilityLabel="Add a reaction" accessibilityRole="button" hitSlop={10} onPress={() => setOpen(true)} style={s.act}>
          <Smile on={on} />
        </Pressable>
        {chips.length === 0 ? children : null}
      </View>
      {chips.length > 0 ? (
        <View style={s.chips}>
          {chips.map((chip) => (
            <Pressable accessibilityLabel={`${chip.label}, ${chip.count}${chip.mine ? ', you reacted' : ''}`} accessibilityRole="button" hitSlop={4} key={chip.key} onPress={() => void react(room, post, chip.key, !chip.mine)}>
              {chip.word ? (
                <View style={s.word}>
                  <Sticker chosen={chip.mine} size="chip" word={chip.word} />
                  {chip.count > 1 ? <Text style={[s.count, { color: on }]}>{chip.count}</Text> : null}
                </View>
              ) : (
                <View style={[s.pill, { borderColor: chip.mine ? on : 'transparent' }]}>
                  <Text style={{ fontSize: 15 }}>{chip.text}</Text>
                  <Text style={[s.count, { color: on }]}>{chip.count}</Text>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      ) : null}
      {chips.length > 0 ? children : null}
      <ReactionSheet heading={post.title} mine={given(post, ME)} onClose={() => setOpen(false)} onReact={(key, now) => void react(room, post, key, now)} visible={open} />
    </View>
  );
}

/** Drawn, because Apple's own smile comes out as a solid black disc next to the outlined heart. */
const Smile = ({ on }: { on: ColorValue }) => (
  <View style={[s.face, { borderColor: on }]}>
    <View style={s.eyes}><View style={[s.eye, { backgroundColor: on }]} /><View style={[s.eye, { backgroundColor: on }]} /></View>
    <View style={[s.mouth, { borderColor: on }]} />
  </View>
);

const s = StyleSheet.create({
  face: { alignItems: 'center', borderRadius: 10, borderWidth: 1.4, height: 20, paddingTop: 4.5, width: 20 },
  eyes: { flexDirection: 'row', gap: 3.6 },
  eye: { borderRadius: 1.2, height: 2.6, width: 2.4 },
  mouth: { borderBottomLeftRadius: 5, borderBottomRightRadius: 5, borderTopWidth: 0, borderWidth: 1.4, height: 4.6, marginTop: 1.6, width: 9 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 18 },
  act: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  count: { fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  chips: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  word: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  pill: { alignItems: 'center', backgroundColor: 'rgba(128,128,128,0.2)', borderRadius: 14, borderWidth: 1.5, flexDirection: 'row', gap: 4, height: 28, paddingHorizontal: 9 },
});
