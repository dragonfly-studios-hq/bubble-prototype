import type { ChatMessage, ChatReactionKey } from '@bubble/shared';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useLines } from '@/ui/useLines';
import { quickEmoji, quickWords, useReactionUse } from './reactionUse';
import { EmojiPicker, WordPicker } from './ReactionPicker';
import { chatSummary } from './rules';
import { Sticker } from './Sticker';
import { emojiOf, reactionLabel, wordFor } from './words';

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
  const { height } = useWindowDimensions();
  const { use, record } = useReactionUse();
  const [view, setView] = useState<'menu' | 'emoji' | 'words'>('menu');
  const close = () => {
    setView('menu');
    onClose();
  };
  const pick = (run: () => void) => () => {
    close();
    run();
  };
  const mineKeys = new Set(message?.reactions.filter((r) => r.mine).map((r) => r.reaction));
  const react = (key: string) => {
    const on = mineKeys.has(key);
    if (!on) record(key);
    close();
    onReact(key, !on);
  };
  return (
    <Modal animationType="fade" onRequestClose={close} transparent visible={message !== null}>
      <Pressable accessibilityLabel="Close" onPress={close} style={styles.shade} />
      {message && view !== 'menu' ? (
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 8 }]}>
          {view === 'emoji' ? (
            <EmojiPicker height={Math.min(height * 0.62, 560)} mine={mineKeys} onBack={() => setView('menu')} onPick={react} use={use} />
          ) : (
            <WordPicker height={Math.min(height * 0.4, 320)} mine={mineKeys} onBack={() => setView('menu')} onPick={react} use={use} />
          )}
        </View>
      ) : message ? (
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 8 }]}>
          <Text numberOfLines={2} style={styles.quote}>
            {mine ? 'You' : message.senderName}: {chatSummary(message)}
          </Text>
          <View style={styles.reactions}>
            {quickEmoji(use).map((key) => {
              const on = mineKeys.has(key);
              const label = reactionLabel(key);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={on ? `Take back ${label}` : `React with ${label}`}
                  onPress={() => react(key)}
                  style={({ pressed }) => [styles.reaction, on && [styles.on, lines.chosen], pressed && styles.pressed]}>
                  <Text style={styles.emoji}>{emojiOf(key)}</Text>
                </Pressable>
              );
            })}
            <More label="More emoji" onPress={() => setView('emoji')} />
          </View>
          <View style={styles.words}>
            {quickWords(use).map((key) => {
              const word = wordFor(key);
              if (!word) return null;
              const on = mineKeys.has(key);
              return <Sticker key={key} word={word} chosen={on} accessibilityLabel={on ? `Take back ${word.label}` : `React with ${word.label}`} onPress={() => react(key)} />;
            })}
            <More label="More reactions" small onPress={() => setView('words')} />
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

function More({ label, small, onPress }: { label: string; small?: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.more, small && styles.moreSmall, pressed && styles.pressed]}>
      <Icon name="plus" size={small ? 16 : 20} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(10,8,12,0.45)', flex: 1 },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, bottom: 0, left: 0, paddingHorizontal: 20, paddingTop: 20, position: 'absolute', right: 0 },
  quote: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  reactions: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 14, paddingTop: 14 },
  reaction: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
  more: { alignItems: 'center', borderColor: colors.edge, borderRadius: 24, borderWidth: 1.5, height: 48, justifyContent: 'center', width: 48 },
  moreSmall: { borderRadius: 20, height: 40, width: 40 },
  words: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingBottom: 14 },
  on: { borderWidth: 2 },
  emoji: { fontSize: 24 },
  row: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth, justifyContent: 'center', minHeight: 52 },
  rowText: { color: colors.ink, fontSize: 17, fontWeight: '500' },
  danger: { color: colors.danger },
  pressed: { opacity: 0.6 },
});
