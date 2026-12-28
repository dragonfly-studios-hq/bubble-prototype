import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { SmallButton } from '@/ui/SmallButton';
import type { HostNote } from './host';

/** The host's own to-do list. Each line has its button, so nothing has to be looked for. */
export function HostNotes({ notes, onPress }: { notes: HostNote[]; onPress(note: HostNote): void }) {
  return (
    <View style={styles.list}>
      {notes.map((note) => (
        <View key={note.key} style={styles.row}>
          <View style={styles.words}>
            <Text style={styles.title}>{note.title}</Text>
            <Text numberOfLines={2} style={styles.line}>
              {note.line}
            </Text>
          </View>
          <SmallButton label={note.button} name={`${note.button}: ${note.title}`} onPress={() => onPress(note)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  words: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  line: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
});
