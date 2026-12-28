import { StyleSheet, Text, View } from 'react-native';

import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar } from './Avatar';

/** A few people as overlapping circles. Decorative: the control around it names them. */
export function Faces({ people, size = 24, most = 3 }: { people: { userId: string; displayName: string }[]; size?: number; most?: number }) {
  // A lone extra person takes no more room than the count would.
  const shown = people.length <= most + 1 ? people : people.slice(0, most);
  const rest = people.length - shown.length;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.row}>
      {shown.map((person, index) => (
        <View key={person.userId} style={index > 0 && { marginLeft: -size * 0.3 }}>
          <Avatar initial={initialOf(person.displayName)} seed={person.userId} size={size} />
        </View>
      ))}
      {rest > 0 ? (
        <View style={[styles.rest, { borderRadius: size / 2, height: size, marginLeft: -size * 0.3, minWidth: size }]}>
          <Text style={styles.count}>+{rest}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row' },
  rest: { alignItems: 'center', backgroundColor: colors.ink, justifyContent: 'center', paddingHorizontal: 4 },
  count: { color: colors.canvas, fontSize: 11, fontWeight: '700' },
});
