import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';

/** A few people as faces with their names under them. */
export function People({ people, userId }: { people: { userId: string; displayName: string }[]; userId: string }) {
  return (
    <View style={styles.row}>
      {people.map((person) => (
        <View key={person.userId} accessible accessibilityLabel={person.userId === userId ? 'You' : person.displayName} style={styles.person}>
          <Avatar initial={person.displayName.slice(0, 1).toUpperCase()} seed={person.userId} size={48} />
          <Text numberOfLines={1} style={styles.name}>
            {person.userId === userId ? 'You' : person.displayName}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, rowGap: 12 },
  person: { alignItems: 'center', gap: 5, width: 60 },
  name: { color: colors.ink, fontSize: 13, fontWeight: '500' },
});
