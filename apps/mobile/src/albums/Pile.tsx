import type { Attachment } from '@bubble/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { filmOf, type Theme } from '@/looks/looks';
import { isVideoFile } from '@/media/rules';
import { useSignedUrls } from '@/media/useSignedUrls';
import { Icon } from '@/ui/Icon';
import { Drift } from '@/looks/Drift';
import { FRONT, pileOf } from './rules';

/**
 * A night's best photos, each inside its own soap bubble, the photo of the night in the biggest. With no photos the
 * bubbles are empty. Decorative: whatever is around it says what it is.
 */
export function Pile({ files, theme, seed }: { files: Attachment[]; theme: Theme; seed: string }) {
  const [width, setWidth] = useState(0);
  const { urls } = useSignedUrls(files.map((file) => file.path));
  const { height, spots } = pileOf(files.length || FRONT, width);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {spots.map((spot, index) => {
        const file = files[index];
        const url = file && urls[file.path];
        return (
          <Drift key={file?.id ?? index} turn={index} style={{ height: spot.size, left: spot.left, position: 'absolute', top: spot.top, width: spot.size }}>
            {file ? (
              <View style={[styles.inside, { borderRadius: spot.size }]}>
                <LinearGradient colors={[theme.a, theme.b]} style={StyleSheet.absoluteFill} />
                {isVideoFile(file) ? (
                  <Icon name="play.fill" size={spot.size * 0.24} color="#ffffff" />
                ) : url ? (
                  <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: file.path }} style={StyleSheet.absoluteFill} transition={180} />
                ) : null}
              </View>
            ) : null}
            <Image source={filmOf(`${seed}${index}`)} style={[StyleSheet.absoluteFill, !file && styles.empty]} />
          </Drift>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { alignItems: 'center', bottom: '4%', justifyContent: 'center', left: '4%', overflow: 'hidden', position: 'absolute', right: '4%', top: '4%' },
  empty: { opacity: 0.75 },
});
