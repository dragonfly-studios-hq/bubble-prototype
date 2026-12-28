import type { AlbumCard, Bubble } from '@bubble/shared';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { filmOf, themeOf } from '@/looks/looks';
import { isVideoFile } from '@/media/rules';
import { useSignedUrls } from '@/media/useSignedUrls';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { fillLine, nightLine } from './rules';

const SIZE = 116;

/** Nights you've had, side by side, each its best photo in a soap bubble. */
export function NightStrip({ albums, bubble, onOpen }: { albums: AlbumCard[]; bubble: Bubble; onOpen(eventId: string): void }) {
  const { urls } = useSignedUrls(albums.flatMap((album) => (album.front[0] ? [album.front[0].path] : [])));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} style={styles.bleed}>
      {albums.map((album) => {
        const front = album.front[0];
        const url = front && urls[front.path];
        return (
          <Pressable
            key={album.eventId}
            accessibilityRole="button"
            accessibilityLabel={`${album.title}, ${nightLine(album.at)}. ${fillLine(album)}`}
            onPress={() => onOpen(album.eventId)}
            style={({ pressed }) => [styles.night, pressed && styles.pressed]}>
            <View style={styles.bubble}>
              <View style={[styles.inside, { backgroundColor: themeOf(bubble.id, bubble.look).a }, !front && styles.clear]}>
                {front && isVideoFile(front) ? (
                  <Icon name="play.fill" size={26} color="#ffffff" />
                ) : url ? (
                  <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: front.path }} style={StyleSheet.absoluteFill} transition={180} />
                ) : null}
              </View>
              <Image source={filmOf(album.eventId)} style={StyleSheet.absoluteFill} />
            </View>
            <Text numberOfLines={1} style={styles.title}>
              {album.title}
            </Text>
            <Text numberOfLines={1} style={styles.line}>
              {nightLine(album.at)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  strip: { gap: 14, paddingHorizontal: 20 },
  night: { alignItems: 'center', gap: 2, width: SIZE },
  pressed: { opacity: 0.6 },
  bubble: { height: SIZE, marginBottom: 6, width: SIZE },
  inside: { alignItems: 'center', borderRadius: SIZE, bottom: '5%', justifyContent: 'center', left: '5%', overflow: 'hidden', position: 'absolute', right: '5%', top: '5%' },
  clear: { opacity: 0.3 },
  title: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  line: { color: colors.quiet, fontSize: 13 },
});
