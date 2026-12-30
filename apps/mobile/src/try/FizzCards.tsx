// Cards Fizz posts in a bubble (a member's birthday today). They are real chat messages, so a reply opens the thread
// and a reaction is the chat's own: heart it, reply, or add a reaction from the full set.
import type { ChatReactionKey, FizzCard, ReactionSummary } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ReactionSheet } from '@/chat/ReactionSheet';
import { Sticker } from '@/chat/Sticker';
import { reactionChips } from '@/chat/words';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** The cards to show, or none when they can't be loaded: a missing card is never worth an error on the front page. */
export function useFizzCards(bubbleId: string, enabled: boolean) {
  const [cards, setCards] = useState<FizzCard[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let live = true;
      api.listBubbleCards(bubbleId).then((next) => live && setCards(next), () => {});
      return () => {
        live = false;
      };
    }, [bubbleId, enabled]),
  );
  const setReactions = (messageId: string, reactions: ReactionSummary[]) =>
    setCards((all) => all.map((c) => (c.message.id === messageId ? { ...c, message: { ...c.message, reactions } } : c)));
  return { cards, setReactions };
}

export function FizzCards({ bubbleId, cards, setReactions }: { bubbleId: string; cards: FizzCard[]; setReactions(id: string, reactions: ReactionSummary[]): void }) {
  if (cards.length === 0) return null;
  return (
    <View style={{ gap: 14, paddingHorizontal: 14, paddingBottom: 14 }}>
      {cards.map((card) => <FizzCardView bubbleId={bubbleId} card={card} key={card.message.id} setReactions={setReactions} />)}
    </View>
  );
}

function FizzCardView({ bubbleId, card, setReactions }: { bubbleId: string; card: FizzCard; setReactions(id: string, reactions: ReactionSummary[]): void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { id, body, reactions, thread } = card.message;
  const heart = reactions.find((r) => r.reaction === 'love');
  const loved = heart?.mine ?? false;
  const hearts = heart?.count ?? 0;
  const react = (key: string, on: boolean) => {
    api.setChatReaction(id, key as ChatReactionKey, on).then((next) => setReactions(id, next), () => {});
  };
  const replies = thread?.count ?? 0;
  return (
    <View style={s.card}>
      <View style={s.who}>
        <Text style={s.cake}>{card.kind === 'birthday' ? '🎂' : '🏆'}</Text>
        <Text style={s.name}>Fizz</Text>
      </View>
      {card.gameId ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${body}. See the leaderboard`} onPress={() => router.push({ pathname: '/game/[id]', params: { id: card.gameId! } })}>
          <Text style={s.body}>{body}</Text>
          <Text style={s.more}>See the leaderboard</Text>
        </Pressable>
      ) : (
        <Text style={s.body}>{body}</Text>
      )}
      <View style={s.row}>
        <Pressable accessibilityLabel={loved ? 'Take back your heart' : 'Heart'} accessibilityRole="button" hitSlop={10} onPress={() => react('love', !loved)} style={s.act}>
          <Icon name={loved ? 'heart.fill' : 'heart'} size={20} color={colors.ink} />
          <Text style={s.count}>{hearts || ''}</Text>
        </Pressable>
        <Pressable accessibilityLabel={replies === 1 ? 'Reply, 1 reply' : `Reply, ${replies} replies`} accessibilityRole="button" hitSlop={10} onPress={() => router.push({ pathname: '/thread/[messageId]', params: { messageId: id, bubbleId } })} style={s.act}>
          <Icon name="bubble.left" size={19} color={colors.ink} />
          <Text style={s.count}>{replies || ''}</Text>
        </Pressable>
        {reactionChips(reactions.filter((r) => r.reaction !== 'love')).map((chip) => (
          <Pressable key={chip.key} accessibilityRole="button" accessibilityLabel={`${chip.label}, ${chip.count}${chip.mine ? ', you reacted' : ''}`} hitSlop={4} onPress={() => react(chip.key, !chip.mine)}>
            {chip.word ? (
              <Sticker word={chip.word} size="chip" chosen={chip.mine} />
            ) : (
              <View style={[s.pill, chip.mine && s.mine]}>
                <Text style={s.emoji}>{chip.text}</Text>
                <Text style={s.count}>{chip.count}</Text>
              </View>
            )}
          </Pressable>
        ))}
        <Pressable accessibilityLabel="Add a reaction" accessibilityRole="button" hitSlop={8} onPress={() => setOpen(true)} style={s.add}>
          <Icon name="plus" size={15} color={colors.ink} />
        </Pressable>
      </View>
      <ReactionSheet visible={open} mine={new Set(reactions.filter((r) => r.mine).map((r) => r.reaction))} onClose={() => setOpen(false)} onReact={react} heading={body} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 22, borderWidth: 1, gap: 10, padding: 16 },
  who: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  cake: { fontSize: 20 },
  name: { color: colors.quiet, fontSize: 14, fontWeight: '700' },
  body: { color: colors.ink, fontSize: 19, fontWeight: '600', lineHeight: 25 },
  more: { color: colors.quiet, fontSize: 14, fontWeight: '600', paddingTop: 4 },
  row: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingTop: 2 },
  act: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  count: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  pill: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 14, flexDirection: 'row', gap: 4, height: 28, paddingHorizontal: 9 },
  mine: { borderColor: colors.ink, borderWidth: 1.5 },
  emoji: { fontSize: 15 },
  add: { alignItems: 'center', borderColor: colors.line, borderRadius: 14, borderWidth: 1.5, height: 28, justifyContent: 'center', opacity: 0.8, width: 28 },
});
