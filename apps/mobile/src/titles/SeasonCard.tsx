import type { Bubble, TitlesPage } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { SeasonMarks } from './SeasonMarks';
import { inWords, seasonName } from './rules';

/** Where the season stands, one tap from the bubble's name. Opens the titles. */
export function SeasonCard({ bubble, page, onPress }: { bubble: Bubble; page: TitlesPage; onPress(): void }) {
  const { number, week, marks } = page.season;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${seasonName(number)}, week ${inWords(week)} of eight. See titles`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.top}>
        <Text style={styles.title}>{seasonName(number)}</Text>
        <Text style={styles.week}>Week {week} of 8</Text>
        <Icon name="chevron.right" size={13} color={colors.quiet} />
      </View>
      <SeasonMarks bubble={bubble} marks={marks} />
      <Text style={styles.link}>See titles</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 22, gap: 14, padding: 18 },
  pressed: { opacity: 0.7 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  title: { color: colors.ink, flex: 1, fontSize: 20, fontWeight: '700' },
  week: { color: colors.quiet, fontSize: 15 },
  link: { color: colors.ink, fontSize: 15, fontWeight: '600' },
});
