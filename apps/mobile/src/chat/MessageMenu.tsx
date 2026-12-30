import type { ChatMessage, ChatReactionKey } from '@bubble/shared';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';
import { ReactionSheet } from './ReactionSheet';
import { chatSummary } from './rules';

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
  const pick = (run: () => void) => () => {
    onClose();
    run();
  };
  const mineKeys = new Set(message?.reactions.filter((r) => r.mine).map((r) => r.reaction));
  return (
    <ReactionSheet visible={message !== null} mine={mineKeys} onClose={onClose} onReact={onReact} heading={message ? `${mine ? 'You' : message.senderName}: ${chatSummary(message)}` : undefined}>
      {onAnswer ? <Row label="Reply in a thread" onPress={pick(onAnswer)} /> : null}
      {onPrivate ? <Row label="Reply privately" onPress={pick(onPrivate)} /> : null}
      {onShare ? <Row label="Share to other bubbles" onPress={pick(onShare)} /> : null}
      {onList ? <Row label="Put it on the List" onPress={pick(onList)} /> : null}
      {onKeep ? <Row label="Make it Lore" onPress={pick(onKeep)} /> : null}
      {canDelete ? <Row label="Delete for everyone" danger onPress={pick(onDelete)} /> : null}
      {mine ? null : <Row label="Report" danger onPress={pick(onReport)} />}
    </ReactionSheet>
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
  row: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: 52 },
  rowText: { color: colors.ink, fontSize: 17, fontWeight: '500' },
  danger: { color: colors.danger },
  pressed: { opacity: 0.6 },
});
