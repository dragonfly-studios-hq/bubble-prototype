import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLines } from '@/ui/useLines';
import type { Word } from './words';

type Props = {
  word: Word;
  /** `chip` sits under a message, `pill` in the menu, `big` in the full list. */
  size?: 'chip' | 'pill' | 'big';
  chosen?: boolean;
  tilted?: boolean;
  onPress?(): void;
  accessibilityLabel?: string;
};

/** A word reaction drawn as a sticker: a pale colour of its own, a small emoji in front, a white edge and a slight lean. */
export function Sticker({ word, size = 'pill', chosen, tilted = true, onPress, accessibilityLabel }: Props) {
  const lines = useLines();
  const s = SIZES[size];
  const body = (
    <View style={[styles.sticker, { backgroundColor: word.tint, borderRadius: s.height / 2, height: s.height, paddingHorizontal: s.pad }, size !== 'chip' && styles.edge, chosen && [styles.chosen, lines.chosen], tilted && size !== 'chip' ? { transform: [{ rotate: `${word.tilt}deg` }] } : null]}>
      <Text style={{ fontSize: s.icon }}>{word.icon}</Text>
      <Text style={[styles.text, { fontSize: s.text }]}>{word.label}</Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={4} onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
      {body}
    </Pressable>
  );
}

const SIZES = {
  chip: { height: 26, pad: 8, icon: 13, text: 13 },
  pill: { height: 40, pad: 12, icon: 17, text: 16 },
  big: { height: 48, pad: 16, icon: 21, text: 19 },
};

const styles = StyleSheet.create({
  sticker: { alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center' },
  edge: { borderColor: '#ffffff', borderWidth: 2, shadowColor: '#17131b', shadowOffset: { height: 1, width: 0 }, shadowOpacity: 0.18, shadowRadius: 2 },
  chosen: { borderWidth: 2.5 },
  text: { color: '#17131b', fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
