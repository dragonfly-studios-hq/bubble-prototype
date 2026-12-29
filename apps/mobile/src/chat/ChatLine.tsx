import type { Bet, ChatMessage, ChatReactionKey, EventSummary } from '@bubble/shared';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BetCard } from '@/bets/BetCard';
import type { Theme } from '@/looks/looks';
import { MediaGrid } from '@/media/MediaGrid';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { UpdateCard } from '@/updates/UpdateCard';
import { Avatar } from '@/ui/Avatar';
import { Faces } from '@/ui/Faces';
import { useLines } from '@/ui/useLines';
import { PlanCard } from './PlanCard';
import { chatSummary, chatTime, repliesLine, type Row } from './rules';
import { SwipeToThread } from './SwipeToThread';
import { Sticker } from './Sticker';
import { reactionChips } from './words';

type Props = {
  row: Row;
  userId: string;
  theme: Theme;
  onMenu(): void;
  onReact(key: ChatReactionKey, on: boolean): void;
  /** A bet changed: the message as it is now. */
  onChange(message: ChatMessage): void;
  onStale(): void;
  /** Opens the thread. Left out inside one. */
  onThread?(): void;
  /** The message its thread started with, which answers don't have to quote. */
  rootId?: string;
};

/** One line of the group chat: yours on the right in the bubble's colour, everyone else's on the left. */
export const ChatLine = memo(function ChatLine({ row, userId, theme, onMenu, onReact, onChange, onStale, onThread, rootId }: Props) {
  const lines = useLines();
  const { message, first, last, time } = row;
  const mine = message.senderId === userId;
  const on = mine ? { color: theme.onMine } : null;
  const shown = reactionChips(message.reactions);
  const answer = message.replyTo && message.replyTo.id !== rootId ? message.replyTo : null;
  const { thread } = message;
  const card = !!(message.bet || message.update || message.plan);
  const replies = thread?.count ?? 0;
  return (
    <View style={(first || card) && styles.first}>
      {time ? <Text style={styles.time}>{time}</Text> : null}
      <View style={[styles.line, mine && styles.lineMine]}>
        {mine ? null : <View style={styles.face}>{last ? <Avatar initial={initialOf(message.senderName)} seed={message.senderId} size={30} /> : null}</View>}
        <View style={[styles.column, mine && styles.columnMine, card && styles.wide]}>
          {message.bet ? <Text style={styles.name}>{mine ? 'You' : message.senderName} called it</Text> : first && !mine ? <Text style={styles.name}>{message.senderName}</Text> : null}
          {message.bet ? (
            <SwipeToThread onThread={onThread}>
              <View style={styles.bet}>
                <BetCard message={message as ChatMessage & { bet: Bet }} onChange={onChange} onHold={onMenu} onStale={onStale} onThread={onThread} replies={replies} theme={theme} userId={userId} />
              </View>
            </SwipeToThread>
          ) : message.update ? (
            <SwipeToThread onThread={onThread}>
              <UpdateCard name={mine ? 'You' : message.senderName} onHold={onMenu} onThread={onThread} replies={replies} theme={theme} update={message.update} />
            </SwipeToThread>
          ) : message.plan ? (
            <SwipeToThread onThread={onThread}>
              <PlanCard message={message as ChatMessage & { plan: EventSummary }} name={mine ? 'You' : message.senderName} onChange={onChange} onHold={onMenu} onStale={onStale} onThread={onThread} replies={replies} theme={theme} />
            </SwipeToThread>
          ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityActions={[{ name: 'menu', label: 'React, answer or more' }]}
            accessibilityHint="Press and hold for more"
            accessibilityLabel={`${mine ? 'You' : message.senderName}, ${chatTime(message.createdAt)}: ${chatSummary(message)}${message.lore ? ', kept as Lore' : ''}`}
            delayLongPress={280}
            onAccessibilityAction={onMenu}
            onLongPress={onMenu}
            style={({ pressed }) => [
              styles.bubble,
              mine ? { backgroundColor: theme.mine } : styles.theirs,
              last && (mine ? styles.tailMine : styles.tailTheirs),
              pressed && styles.pressed,
            ]}>
            {answer ? (
              <View style={[styles.quote, { borderLeftColor: mine ? theme.onMine : colors.quiet }]}>
                {answer.senderName ? <Text style={[styles.quoteName, on]}>{answer.senderName}</Text> : null}
                <Text numberOfLines={2} style={[styles.quoteText, on]}>
                  {answer.id ? answer.excerpt || 'A photo or video' : 'A message that’s no longer here'}
                </Text>
              </View>
            ) : null}
            {message.attachments.length > 0 ? (
              <View style={styles.media}>
                <MediaGrid attachments={message.attachments} onHold={onMenu} />
              </View>
            ) : null}
            {message.body ? <Text style={[styles.body, on]}>{message.body}</Text> : null}
          </Pressable>
          )}
          {shown.length > 0 ? (
            <View style={styles.reactions}>
              {shown.map((r) => (
                <Pressable
                  key={r.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.label}, ${r.count}${r.mine ? ', you reacted' : ''}`}
                  hitSlop={6}
                  onPress={() => onReact(r.key, !r.mine)}
                  style={[styles.reaction, r.word && styles.wordHolder, r.mine && !r.word && lines.chosen]}>
                  {r.word ? <Sticker word={r.word} size="chip" chosen={r.mine} /> : <Text style={styles.emoji}>{r.text}</Text>}
                  {r.count > 1 ? <Text style={styles.count}>{r.count}</Text> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
          {thread && onThread && !card ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${repliesLine(thread.count)}, last ${chatTime(thread.lastAt)}. Open the thread`}
              hitSlop={6}
              onPress={onThread}
              style={({ pressed }) => [styles.thread, pressed && styles.pressed]}>
              <Faces people={thread.people} size={22} />
              <Text style={styles.threadText}>{repliesLine(thread.count)}</Text>
              <Text style={styles.threadTime}>{chatTime(thread.lastAt)}</Text>
            </Pressable>
          ) : null}
          {message.lore ? <Text style={styles.lore}>Lore</Text> : null}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  first: { paddingTop: 10 },
  time: { color: colors.quiet, fontSize: 12, fontWeight: '500', paddingBottom: 10, paddingTop: 6, textAlign: 'center' },
  line: { alignItems: 'flex-end', flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 2 },
  lineMine: { justifyContent: 'flex-end' },
  face: { width: 30 },
  column: { alignItems: 'flex-start', flexShrink: 1, maxWidth: '80%' },
  columnMine: { alignItems: 'flex-end' },
  wide: { maxWidth: '88%', width: 300 },
  bet: { alignSelf: 'stretch' },
  name: { color: colors.quiet, fontSize: 13, fontWeight: '600', paddingBottom: 3, paddingLeft: 12 },
  bubble: { borderRadius: 20, gap: 6, paddingHorizontal: 14, paddingVertical: 9 },
  theirs: { backgroundColor: colors.card, borderColor: colors.edge, borderWidth: StyleSheet.hairlineWidth },
  tailMine: { borderBottomRightRadius: 6 },
  tailTheirs: { borderBottomLeftRadius: 6 },
  pressed: { opacity: 0.8 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 22 },
  media: { marginHorizontal: -8, marginTop: -3, width: 240 },
  quote: { borderLeftWidth: 2, opacity: 0.85, paddingLeft: 9 },
  quoteName: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  quoteText: { color: colors.ink, fontSize: 14, lineHeight: 18 },
  reactions: { flexDirection: 'row', gap: 4, marginTop: -5, paddingHorizontal: 8 },
  reaction: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 13, borderWidth: 1, flexDirection: 'row', gap: 3, height: 26, paddingHorizontal: 7 },
  thread: { alignItems: 'center', flexDirection: 'row', gap: 7, minHeight: 34, paddingHorizontal: 8, paddingTop: 4 },
  threadText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  threadTime: { color: colors.quiet, fontSize: 13 },
  lore: { color: colors.quiet, fontSize: 12, fontWeight: '600', paddingHorizontal: 12, paddingTop: 3 },
  emoji: { fontSize: 13 },
  wordHolder: { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 0 },
  count: { color: colors.ink, fontSize: 12, fontWeight: '600' },
});
