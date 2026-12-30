import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useLines } from '@/ui/useLines';
import { EMOJI_GROUPS } from './emoji';
import { recentEmoji, sortedWords, type Use } from './reactionUse';
import { Sticker } from './Sticker';
import { emojiOf, keyOfEmoji, reactionLabel, wordFor } from './words';

type Shared = {
  use: Use;
  /** The reactions you already left on this message. */
  mine: Set<string>;
  onPick(key: string): void;
  onBack(): void;
  height: number;
};

function Header({ title, onBack }: { title: string; onBack(): void }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to the menu" hitSlop={10} onPress={onBack} style={styles.back}>
        <Icon name="chevron.left" size={18} color={colors.ink} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
    </View>
  );
}

function Cell({ emoji, chosen, onPress }: { emoji: string; chosen: boolean; onPress(): void }) {
  const lines = useLines();
  const label = reactionLabel(keyOfEmoji(emoji));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={chosen ? `Take back ${label}` : `React with ${label}`}
      onPress={onPress}
      style={({ pressed }) => [styles.cell, chosen && [styles.chosen, lines.chosen], pressed && styles.pressed]}>
      <Text style={styles.emoji}>{emoji}</Text>
    </Pressable>
  );
}

/** Every emoji, in groups, with the ones this phone's owner uses most on top. */
export function EmojiPicker({ use, mine, onPick, onBack, height }: Shared) {
  const recent = recentEmoji(use).map(emojiOf);
  return (
    <View style={{ height }}>
      <Header title="Emoji" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.group}>Most used</Text>
        <View style={styles.grid}>
          {recent.map((emoji) => (
            <Cell key={`recent-${emoji}`} emoji={emoji} chosen={mine.has(keyOfEmoji(emoji))} onPress={() => onPick(keyOfEmoji(emoji))} />
          ))}
        </View>
        {EMOJI_GROUPS.map((group) => (
          <View key={group.key}>
            <Text style={styles.group}>{group.title}</Text>
            <View style={styles.grid}>
              {group.emoji.map((emoji) => (
                <Cell key={emoji} emoji={emoji} chosen={mine.has(keyOfEmoji(emoji))} onPress={() => onPick(keyOfEmoji(emoji))} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** All the word reactions, the most used first. */
export function WordPicker({ use, mine, onPick, onBack, height }: Shared) {
  return (
    <View style={{ height }}>
      <Header title="Reactions" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.stickers}>
          {sortedWords(use).map((key) => {
            const word = wordFor(key);
            if (!word) return null;
            const on = mine.has(key);
            return <Sticker key={key} word={word} size="big" chosen={on} accessibilityLabel={on ? `Take back ${reactionLabel(key)}` : `React with ${reactionLabel(key)}`} onPress={() => onPick(key)} />;
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingBottom: 6 },
  back: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  scroll: { paddingBottom: 24 },
  group: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.4, paddingBottom: 6, paddingTop: 14, textTransform: 'uppercase' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { alignItems: 'center', borderRadius: 12, height: 46, justifyContent: 'center', width: '12.5%' },
  chosen: { backgroundColor: colors.wash, borderWidth: 2 },
  emoji: { fontSize: 28 },
  stickers: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingTop: 18 },
  pressed: { opacity: 0.6 },
});
