import type { AlbumFile } from '@bubble/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Theme } from '@/looks/looks';
import { formatDuration, isVideoFile } from '@/media/rules';
import { useSignedUrls } from '@/media/useSignedUrls';
import { Icon } from '@/ui/Icon';
import { columnsOf, shapeOf } from './rules';

/** Photos in two columns, each in its own shape. */
export function Wall({ files, theme, onOpen }: { files: AlbumFile[]; theme: Theme; onOpen(file: AlbumFile): void }) {
  const { urls, reload } = useSignedUrls(files.map((file) => file.path));
  return (
    <View style={styles.wall}>
      {columnsOf(files).map((column, side) => (
        <View key={side} style={styles.column}>
          {column.map((file) => {
            const video = isVideoFile(file);
            const url = urls[file.path];
            return (
              <Pressable
                key={file.id}
                accessibilityRole="button"
                accessibilityLabel={`${video ? 'Video' : 'Photo'} from ${file.by.displayName}${file.picks > 0 ? `, ${file.picks} ${file.picks === 1 ? 'pick' : 'picks'}` : ''}. Open`}
                onPress={() => (url || video ? onOpen(file) : reload())}
                style={({ pressed }) => [styles.tile, { aspectRatio: 1 / shapeOf(file) }, pressed && styles.pressed]}>
                {video ? (
                  <>
                    <LinearGradient colors={[theme.a, theme.b]} style={[StyleSheet.absoluteFill, styles.dim]} />
                    <Icon name="play.fill" size={28} color="#ffffff" />
                    <Text style={styles.length}>{formatDuration(file.durationMs)}</Text>
                  </>
                ) : url ? (
                  <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" recyclingKey={file.id} source={{ uri: url, cacheKey: file.path }} style={StyleSheet.absoluteFill} transition={160} />
                ) : null}
                {file.picks > 0 ? (
                  <View style={styles.picks}>
                    <Icon name="star.fill" size={12} color="#ffffff" />
                    <Text style={styles.count}>{file.picks}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { flexDirection: 'row', gap: 6 },
  column: { flex: 1, gap: 6 },
  tile: { alignItems: 'center', backgroundColor: 'rgba(125,112,138,0.25)', borderRadius: 16, justifyContent: 'center', overflow: 'hidden', width: '100%' },
  pressed: { opacity: 0.8 },
  dim: { opacity: 0.7 },
  length: { bottom: 10, color: '#ffffff', fontSize: 13, fontWeight: '600', position: 'absolute', right: 12 },
  picks: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.6)', borderRadius: 12, flexDirection: 'row', gap: 4, height: 24, left: 8, paddingHorizontal: 8, position: 'absolute', top: 8 },
  count: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});
