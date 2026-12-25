import { Pressable, StyleSheet, Text, View } from 'react-native';

import { shortAge, type News } from '@/bubbles/rules';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';

/** One bubble's news since you were last there. */
export function NewsLine({ news, onPress }: { news: News; onPress(): void }) {
  const { bubble, latest, count } = news;
  const more = count > 1 ? ` · ${count} new` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${bubble.name}, ${count} new. ${latest.line}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <SoapBubble bubble={bubble} size={38} />
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.line}>
          {latest.line}
        </Text>
        <Text numberOfLines={1} style={styles.name}>
          {bubble.name}
          {more}
        </Text>
      </View>
      <Text style={styles.age}>{shortAge(latest.at)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  pressed: { opacity: 0.6 },
  words: { flex: 1, gap: 1 },
  line: { color: colors.ink, fontSize: 16, fontWeight: '500' },
  name: { color: colors.quiet, fontSize: 14 },
  age: { color: colors.quiet, fontSize: 13 },
});
