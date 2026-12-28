import type { Bubble, Season } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { metLine, seasonName } from '@/titles/rules';
import { SeasonMarks } from '@/titles/SeasonMarks';
import { Icon } from '@/ui/Icon';

/** A finished season, kept with the rest of the group's history. */
export function SeasonRow({ season, bubble, onPress }: { season: Season; bubble: Bubble; onPress(): void }) {
  const line = metLine(season.marks);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${seasonName(season.number)}. ${line}. Open`} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text style={styles.title}>{seasonName(season.number)}</Text>
        <Icon name="chevron.right" size={13} color={colors.quiet} />
      </View>
      <SeasonMarks bubble={bubble} marks={season.marks} size={28} />
      <Text style={styles.line}>{line}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 24, gap: 12, padding: 20 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  line: { color: colors.quiet, fontSize: 15 },
});
