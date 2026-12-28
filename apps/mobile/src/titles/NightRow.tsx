import { StyleSheet, Text, View } from 'react-native';

import { initialOf } from '@/messages/rules';
import { Avatar } from '@/ui/Avatar';

/** Someone and what they hold, on a dark page. */
export function NightRow({ person, line, note }: { person: { userId: string; displayName: string }; line: string; note?: string }) {
  return (
    <View accessible style={styles.row}>
      <Avatar initial={initialOf(person.displayName)} seed={person.userId} size={40} />
      <View style={styles.words}>
        <Text style={styles.name}>{line}</Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 },
  words: { flex: 1, gap: 1 },
  name: { color: '#ffffff', fontSize: 17, fontWeight: '600', lineHeight: 23 },
  note: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
});
