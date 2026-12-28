import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { InfoButton } from '@/ui/InfoButton';

import { LABEL_CHOICES } from './label';

const HELP = 'A small emoji shown before your title, so people can see what the post is about. We pick one from your words; tap to change or remove it.';

/** The emoji that labels the post, chosen from the title and changeable: tap it to pick another or none. */
export function LabelPicker({ label, onChange, disabled = false }: { label: string | null; onChange: (label: string | null) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const choose = (next: string | null) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Label, now ${label ?? 'none'}`}
          accessibilityState={{ expanded: open, disabled }}
          disabled={disabled}
          onPress={() => setOpen((was) => !was)}
          style={styles.pill}>
          <Text style={styles.emoji}>{label ?? '＋'}</Text>
          <Text style={styles.pillText}>{open ? 'Close' : label ? 'Change label' : 'Add a label'}</Text>
        </Pressable>
        <InfoButton title="Label" message={HELP} />
      </View>
      {open ? (
        <View style={styles.grid}>
          {LABEL_CHOICES.map((emoji) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`Use ${emoji}`}
              accessibilityState={{ selected: emoji === label }}
              onPress={() => choose(emoji)}
              style={[styles.choice, emoji === label && styles.chosen]}>
              <Text style={styles.emoji}>{emoji}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" accessibilityLabel="No label" onPress={() => choose(null)} style={[styles.choice, styles.none]}>
            <Text style={styles.pillText}>No label</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  pill: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, flexDirection: 'row', gap: 8, minHeight: 44, paddingHorizontal: 14 },
  pillText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  emoji: { fontSize: 22 },
  grid: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 10 },
  choice: { alignItems: 'center', borderColor: 'transparent', borderRadius: 12, borderWidth: 2, height: 44, justifyContent: 'center', width: 44 },
  chosen: { borderColor: colors.ink },
  none: { paddingHorizontal: 12, width: undefined },
});
