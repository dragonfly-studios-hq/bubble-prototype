import type { BubbleVibe } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { InfoButton } from '@/ui/InfoButton';

const VIBES: { key: BubbleVibe; label: string; line: string }[] = [
  { key: 'chill', label: 'Chill', line: 'Easygoing' },
  { key: 'society', label: 'Society', line: 'A bit more formal' },
];

type Props = { value: BubbleVibe; onChange: (vibe: BubbleVibe) => void };

/** The two vibes a bubble can have, as a card with an (i) that explains them. */
export function VibePicker({ value, onChange }: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Vibe</Text>
        <InfoButton title="Vibe" message="Chill is for friends hanging out. Society is for clubs and circles that like a bit more order. It sets the tone of the bubble." />
      </View>
      <View style={styles.row}>
        {VIBES.map((option) => {
          const on = value === option.key;
          return (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(option.key)}
              style={({ pressed }) => [styles.vibe, on && styles.on, pressed && styles.dim]}>
              <Text style={[styles.name, on && styles.textOn]}>{option.label}</Text>
              <Text style={[styles.line, on && styles.textOn]}>{option.line}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, gap: 12, padding: 16 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.ink, flex: 1, fontSize: 17, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  vibe: { backgroundColor: colors.wash, borderRadius: 16, flex: 1, gap: 2, minHeight: 64, padding: 14 },
  on: { backgroundColor: colors.ink },
  name: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  line: { color: colors.quiet, fontSize: 13 },
  textOn: { color: colors.canvas },
  dim: { opacity: 0.7 },
});
