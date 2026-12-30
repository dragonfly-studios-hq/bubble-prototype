import type { AlbumCard } from '@bubble/shared';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/lib/supabase';
import { useSignedUrls } from '@/media/useSignedUrls';
import { colors } from '@/theme';
import { Section } from '@/ui/Section';
import { sharedPhotos } from './rules';

/** The latest photos from the bubble's nights, on the info page. Nothing shows until there is one. */
export function SharedPhotos({ bubbleId }: { bubbleId: string }) {
  const router = useRouter();
  const [albums, setAlbums] = useState<AlbumCard[]>([]);
  useEffect(() => {
    let live = true;
    api
      .listAlbums(bubbleId)
      .then((cards) => live && setAlbums(cards))
      // A failed read just leaves the section out; the info page doesn't depend on it.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bubbleId]);
  const photos = sharedPhotos(albums);
  const { urls } = useSignedUrls(photos.map((photo) => photo.path));
  if (photos.length === 0) return null;

  return (
    <Section title="Photos">
      <View style={styles.grid}>
        {photos.map((photo) => (
          <Pressable
            key={photo.path}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo from ${photo.title}`}
            onPress={() => router.push({ pathname: '/album/[eventId]', params: { eventId: photo.eventId } })}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
            {urls[photo.path] ? (
              <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: urls[photo.path], cacheKey: photo.path }} style={StyleSheet.absoluteFill} transition={180} />
            ) : null}
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { aspectRatio: 1, backgroundColor: colors.line, borderRadius: 8, overflow: 'hidden', width: '32.4%' },
  pressed: { opacity: 0.6 },
});
