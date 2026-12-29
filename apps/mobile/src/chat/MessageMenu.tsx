import type { ChatMessage, ChatReactionKey } from '@bubble/shared';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { REACTIONS } from '@/feed/rules';
import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { chatSummary } from './rules';
import { WORDS } from './words';

type Props = {
  message: ChatMessage | null;
  mine: boolean;
  canDelete: boolean;
  onClose(): void;
  onReact(key: ChatReactionKey, on: boolean): void;
  /** Left out inside a thread, where the text field already answers. */
  onAnswer?(): void;
  /** Answers only the person who said it; for somebody else's message. */
  onPrivate?(): void;
  /** Shares a card with your other bubbles; only for whoever made it. */
  onShare?(): void;
  /** Puts it on the List; left out when the message couldn't be the name of something. */
  onList?(): void;
  /** Keeps it as Lore; left out when it already is. */
  onKeep?(): void;
  onDelete(): void;
  onReport(): void;
};

/** What you can do with one message, opened by pressing and holding it. */
export function MessageMenu({ message, mine, canDelete, onClose, onReact, onAnswer, onPrivate, onShare, onList, onKeep, onDelete, onReport }: Props) {
  const lines = useLines();
  const { bottom } = useSafeAreaInsets();
  const pick = (run: () => void) => () => {
    onClose();
    run();
  };
  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={message !== null}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={styles.shade} />
      {message ? (
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 8 }]}>
          <Text numberOfLines={2} style={styles.quote}>
            {mine ? 'You' : message.senderName}: {chatSummary(message)}
          </Text>
          <View style={styles.reactions}>
            {REACTIONS.map(({ key, emoji, label }) => {
              const on = message.reactions.some((r) => r.reaction === key && r.mine);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={on ? `Take back ${label}` : `React with ${label}`}
                  onPress={pick(() => onReact(key, !on))}
                  style={({ pressed }) => [styles.reaction, on && [styles.on, lines.chosen], pressed && styles.pressed]}>
                  <Text style={styles.emoji}>{emoji}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.words}>
            {WORDS.map(({ key, label }) => {
              const on = message.reactions.some((r) => r.reaction === key && r.mine);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={on ? `Take back ${label}` : `React with ${label}`}
                  onPress={pick(() => onReact(key, !on))}
                  style={({ pressed }) => [styles.word, on && [styles.on, lines.chosen], pressed && styles.pressed]}>
                  <Text style={styles.wordText}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          {onAnswer ? <Row label="Reply in a thread" onPress={pick(onAnswer)} /> : null}
          {onPrivate ? <Row label="Reply privately" onPress={pick(onPrivate)} /> : null}
          {onShare ? <Row label="Share to other bubbles" onPress={pick(onShare)} /> : null}
          {onList ? <Row label="Put it on the List" onPress={pick(onList)} /> : null}
          {onKeep ? <Row label="Make it Lore" onPress={pick(onKeep)} /> : null}
          {canDelete ? <Row label="Delete for everyone" danger onPress={pick(onDelete)} /> : null}
          {mine ? null : <Row label="Report" danger onPress={pick(onReport)} />}
        </View>
      ) : null}
    </Modal>
  );
}

function Row({ label, danger, onPress }: { label: string; danger?: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={[styles.rowText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(10,8,12,0.45)', flex: 1 },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, bottom: 0, left: 0, paddingHorizontal: 20, paddingTop: 20, position: 'absolute', right: 0 },
  quote: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  reactions: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 10, paddingTop: 14 },
  reaction: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 14 },
  word: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 18, height: 36, justifyContent: 'center', paddingHorizontal: 11 },
  wordText: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  on: { borderWidth: 2 },
  emoji: { fontSize: 24 },
  row: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: 52 },
  rowText: { color: colors.ink, fontSize: 17, fontWeight: '500' },
  danger: { color: colors.danger },
  pressed: { opacity: 0.6 },
});
