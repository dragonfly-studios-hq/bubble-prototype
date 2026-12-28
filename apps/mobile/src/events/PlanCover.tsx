import type { Attachment } from '@bubble/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { useSignedUrls } from '@/media/useSignedUrls';

/** The plan's header picture, or a soft lavender wash while it loads. Decorative: the title sits right below it. */
export function PlanCover({ cover, aspectRatio = 16 / 10, rounded = true }: { cover: Attachment; aspectRatio?: number; rounded?: boolean }) {
  const { urls } = useSignedUrls([cover.path]);
  const url = urls[cover.path];
  return (
    <View style={[styles.frame, { aspectRatio }, !rounded && { borderRadius: 0 }]}>
      <LinearGradient colors={['#e9defa', '#f3ecfb']} style={StyleSheet.absoluteFill} />
      {url ? <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: cover.path }} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 24, overflow: 'hidden', width: '100%' },
});
