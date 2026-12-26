import type { Attachment } from '@bubble/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/ui/Icon';
import { MediaViewer } from './MediaViewer';
import { isVideoFile } from './rules';
import { useSignedUrls } from './useSignedUrls';

/** Many photos and videos, three to a line, on a dark page. */
export function PhotoWall({ attachments }: { attachments: Attachment[] }) {
  const { urls, reload } = useSignedUrls(attachments.map((item) => item.path));
  const [open, setOpen] = useState<number | null>(null);
  return (
    <View style={styles.wall}>
      {attachments.map((item, index) => {
        const url = urls[item.path];
        const video = isVideoFile(item);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`${video ? 'Video' : 'Photo'} ${index + 1} of ${attachments.length}. Open`}
            onPress={() => (url || video ? setOpen(index) : reload())}
            style={styles.tile}>
            {video ? <Icon name="play.fill" size={22} color="#ffffff" /> : url ? <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: item.path }} style={StyleSheet.absoluteFill} /> : null}
          </Pressable>
        );
      })}
      <MediaViewer attachments={attachments} index={open} onClose={() => setOpen(null)} onIndex={setOpen} urls={urls} />
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tile: { alignItems: 'center', aspectRatio: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 10, justifyContent: 'center', overflow: 'hidden', width: '32.4%' },
});
