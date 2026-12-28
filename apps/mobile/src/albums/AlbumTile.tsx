import type { AlbumCard, Bubble } from '@bubble/shared';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { filmOf, nameFont, themeOf } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { fillLine, nightLine } from './rules';
import { Pile } from './Pile';

/** One night's album, on the way in. Until someone adds to it, it's only a line with an empty bubble. */
export function AlbumTile({ album, bubble, onPress }: { album: AlbumCard; bubble: Bubble; onPress(): void }) {
  const empty = album.front.length === 0;
  const line = empty ? 'Got any photos?' : fillLine(album);
  const label = `${album.title}, ${nightLine(album.at)}. ${line}. Open the album`;
  if (empty) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}>
        <Image source={filmOf(album.eventId)} style={styles.bubble} />
        <View style={styles.beside}>
          <Text numberOfLines={1} style={[styles.title, styles.left, nameFont(bubble.look.nameStyle, 20)]}>
            {album.title}
          </Text>
          <Text style={[styles.line, styles.left]}>
            {nightLine(album.at)} · {line}
          </Text>
        </View>
        <Icon name="plus" size={16} color={colors.quiet} />
      </Pressable>
    );
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <Pile files={album.front} theme={themeOf(bubble.id, bubble.look)} seed={album.eventId} />
      <View style={styles.words}>
        <Text numberOfLines={2} style={[styles.title, nameFont(bubble.look.nameStyle, 26)]}>
          {album.title}
        </Text>
        <Text style={styles.line}>
          {nightLine(album.at)} · {line}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 24, gap: 14, overflow: 'hidden', padding: 16, paddingBottom: 18, paddingTop: 20 },
  row: { alignItems: 'center', flexDirection: 'row', paddingBottom: 14, paddingRight: 20, paddingTop: 14 },
  bubble: { height: 52, width: 52 },
  beside: { flex: 1, gap: 2 },
  left: { textAlign: 'left' },
  pressed: { opacity: 0.8 },
  words: { alignItems: 'center', gap: 4 },
  title: { color: colors.ink, textAlign: 'center' },
  line: { color: colors.quiet, fontSize: 14, textAlign: 'center' },
});
