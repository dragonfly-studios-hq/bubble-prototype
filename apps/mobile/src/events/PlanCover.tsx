import type { Attachment } from '@bubble/shared';
import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import { useSignedUrls } from '@/media/useSignedUrls';

/** The picture a host chose for the plan, filling whatever it is put in. Decorative: the title sits on it. */
export function PlanCover({ cover }: { cover: Attachment }) {
  const { urls } = useSignedUrls([cover.path]);
  const url = urls[cover.path];
  return url ? <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: cover.path }} style={StyleSheet.absoluteFill} /> : null;
}
