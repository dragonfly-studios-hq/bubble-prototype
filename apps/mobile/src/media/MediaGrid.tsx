import type { Attachment } from '@bubble/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { MediaViewer } from './MediaViewer';
import { describeAttachments, formatDuration, isVideoFile } from './rules';
import { useSignedUrls } from './useSignedUrls';

/**
 * A post's photos and videos as a tidy grid. Tapping a tile opens the viewer; nothing plays on its own.
 * Videos show a play tile with their length, since the file is only downloaded when someone opens it.
 */
export function MediaGrid({ attachments, onHold }: { attachments: Attachment[]; /** Pressing and holding a tile does what holding the message around it does. */ onHold?(index: number): void }) {
  const { urls, failed, reload } = useSignedUrls(attachments.map((item) => item.path));
  const [open, setOpen] = useState<number | null>(null);
  if (attachments.length === 0) return null;

  const wide = attachments.length === 1;
  const columns = attachments.length === 3 ? 'three' : 'rows';
  return (
    <View accessibilityLabel={describeAttachments(attachments)} style={[styles.grid, columns === 'three' && styles.three]}>
      {attachments.map((item, index) => {
        const video = isVideoFile(item);
        const url = urls[item.path];
        const label = video ? `Video, ${formatDuration(item.durationMs)}. Play` : `Photo ${index + 1} of ${attachments.length}. Open`;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={label}
            delayLongPress={280}
            onLongPress={onHold && (() => onHold(index))}
            onPress={() => (url || video ? setOpen(index) : reload())}
            style={[styles.tile, wide ? styles.single : styles.half, columns === 'three' && index === 0 && styles.tall]}>
            {video ? (
              <View style={styles.video}>
                <Text style={styles.play}>▶</Text>
                <Text style={styles.length}>{formatDuration(item.durationMs)}</Text>
              </View>
            ) : url ? (
              <Image
                accessibilityIgnoresInvertColors
                cachePolicy="disk"
                contentFit="cover"
                recyclingKey={item.id}
                source={{ uri: url, cacheKey: item.path }}
                style={styles.fill}
              />
            ) : (
              <View style={styles.video}>
                <Text style={styles.length}>{failed ? 'Tap to retry' : 'Loading…'}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
      <MediaViewer attachments={attachments} index={open} onClose={() => setOpen(null)} onIndex={setOpen} urls={urls} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  three: { height: 240 },
  tile: { backgroundColor: colors.wash, borderRadius: 10, overflow: 'hidden' },
  single: { aspectRatio: 4 / 3, width: '100%' },
  half: { aspectRatio: 1, flexBasis: '49%', flexGrow: 1 },
  tall: { flexBasis: '100%', aspectRatio: undefined, height: 118 },
  fill: { flex: 1 },
  video: { alignItems: 'center', backgroundColor: colors.night, flex: 1, justifyContent: 'center', gap: 4 },
  play: { color: colors.onNight, fontSize: 28 },
  length: { color: colors.onNight, fontSize: 13, fontWeight: '600' },
});
