import type { AlbumCard, Bubble } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useSwipes } from '@/bubbles/useFold';
import { colors } from '@/theme';
import { PhotoStrip } from '@/updates/PhotoStrip';
import { useUpdatePhotos } from '@/updates/useUpdatePhotos';
import { AlbumTile } from './AlbumTile';

type Props = { albums: AlbumCard[]; bubble: Bubble; problem: string | null; refreshing: boolean; onFold?(away: boolean): void; onRefresh(): void };

/** Every night the bubble has photos of. Nobody makes these: a plan that has started has one. */
export function AlbumsTab({ albums, bubble, problem, refreshing, onFold, onRefresh }: Props) {
  const router = useRouter();
  const swipes = useSwipes(onFold);
  const photos = useUpdatePhotos(bubble.id, albums);
  return (
    <FlatList
      {...swipes}
      data={albums}
      keyExtractor={(album) => album.eventId}
      contentContainerStyle={styles.list}
      initialNumToRender={3}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      ListHeaderComponent={
        <>
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          {photos.length > 0 ? <PhotoStrip attachments={photos} /> : null}
        </>
      }
      ListEmptyComponent={
        photos.length > 0 ? undefined : <View style={styles.none}>
          <Text style={styles.empty}>No nights to look back on yet</Text>
          <Text style={styles.copy}>When a plan starts, its album opens here by itself. Everyone drops in what they took.</Text>
        </View>
      }
      renderItem={({ item }) => <AlbumTile album={item} bubble={bubble} onPress={() => router.push({ pathname: '/album/[eventId]', params: { eventId: item.eventId } })} />}
      ItemSeparatorComponent={() => <View style={styles.gap} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, padding: 16, paddingBottom: 60, paddingTop: 6 },
  gap: { height: 12 },
  none: { flex: 1, gap: 14, justifyContent: 'center', padding: 12 },
  empty: { color: colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15, marginBottom: 12 },
});
