import type { Attachment } from '@bubble/shared';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MediaViewer } from '@/media/MediaViewer';
import { isVideoFile } from '@/media/rules';
import { useSignedUrls } from '@/media/useSignedUrls';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** Photos from the cards people made, above the albums: what happened between the plans. */
export function PhotoStrip({ attachments }: { attachments: Attachment[] }) {
  const { urls, reload } = useSignedUrls(attachments.map((item) => item.path));
  const [open, setOpen] = useState<number | null>(null);
  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={styles.heading}>
        In between
      </Text>
      <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.strip}>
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
              {video ? <Icon name="play.fill" size={22} color={colors.ink} /> : url ? <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: item.path }} style={StyleSheet.absoluteFill} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <MediaViewer attachments={attachments} index={open} onClose={() => setOpen(null)} onIndex={setOpen} urls={urls} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, paddingBottom: 18 },
  heading: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  strip: { marginHorizontal: -16 },
  row: { gap: 8, paddingHorizontal: 16 },
  tile: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 14, height: 116, justifyContent: 'center', overflow: 'hidden', width: 116 },
});
