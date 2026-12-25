import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';

export function PersonRow({ person, detail, label, onPress }: { person: { userId: string; displayName: string }; detail?: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Avatar initial={person.displayName.slice(0, 1).toUpperCase()} seed={person.userId} />
      <View style={styles.words}>
        <Text style={styles.name}>{person.displayName}</Text>
        {detail ? (
          <Text numberOfLines={1} style={styles.detail}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 64, paddingVertical: 8 },
  pressed: { opacity: 0.6 },
  words: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  detail: { color: colors.quiet, fontSize: 15 },
});
