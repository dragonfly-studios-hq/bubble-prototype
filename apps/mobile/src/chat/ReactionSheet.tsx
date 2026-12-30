import { useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useLines } from '@/ui/useLines';
import { quickEmoji, quickWords, useReactionUse } from './reactionUse';
import { EmojiPicker, WordPicker } from './ReactionPicker';
import { Sticker } from './Sticker';
import { emojiOf, reactionLabel, wordFor } from './words';

type Props = {
  visible: boolean;
  /** The reactions you already gave, so tapping one takes it back. */
  mine: Set<string>;
  onClose(): void;
  onReact(key: string, on: boolean): void;
  /** A line of context above the reactions, such as the message they are for. */
  heading?: string;
  /** Rows under the reactions, such as what else you can do with the message. */
  children?: ReactNode;
};

/** The reactions you can give: your five most used emoji and three words, each with a + for the whole set. */
export function ReactionSheet({ visible, mine, onClose, onReact, heading, children }: Props) {
  const lines = useLines();
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { use, record } = useReactionUse();
  const [view, setView] = useState<'menu' | 'emoji' | 'words'>('menu');
  const close = () => {
    setView('menu');
    onClose();
  };
  const react = (key: string) => {
    const on = mine.has(key);
    if (!on) record(key);
    close();
    onReact(key, !on);
  };
  return (
    <Modal animationType="fade" onRequestClose={close} transparent visible={visible}>
      <Pressable accessibilityLabel="Close" onPress={close} style={styles.shade} />
      {visible && view !== 'menu' ? (
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 8 }]}>
          {view === 'emoji' ? (
            <EmojiPicker height={Math.min(height * 0.62, 560)} mine={mine} onBack={() => setView('menu')} onPick={react} use={use} />
          ) : (
            <WordPicker height={Math.min(height * 0.4, 320)} mine={mine} onBack={() => setView('menu')} onPick={react} use={use} />
          )}
        </View>
      ) : visible ? (
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: bottom + 8 }]}>
          {heading ? (
            <Text numberOfLines={2} style={styles.quote}>
              {heading}
            </Text>
          ) : null}
          <View style={styles.reactions}>
            {quickEmoji(use).map((key) => {
              const on = mine.has(key);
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
              const on = mine.has(key);
              return <Sticker key={key} word={word} chosen={on} accessibilityLabel={on ? `Take back ${word.label}` : `React with ${word.label}`} onPress={() => react(key)} />;
            })}
            <More label="More reactions" small onPress={() => setView('words')} />
          </View>
          {children}
        </View>
      ) : null}
    </Modal>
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
  pressed: { opacity: 0.6 },
});
