import { Image } from 'expo-image';
import { Image as TiledImage, StyleSheet, View } from 'react-native';

import { useSignedUrls } from '@/media/useSignedUrls';
import { PLAIN_LOOK, themeOf, type Dressed } from './looks';

const GRAIN = require('../../assets/looks/grain.png');

/** Film grain over whatever is behind it. */
export function Grain({ strength = 0.2 }: { strength?: number }) {
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.frame]}>
      <TiledImage resizeMode="repeat" source={GRAIN} style={[styles.tile, { opacity: strength }]} />
    </View>
  );
}

/** A bubble's own photo, filling its parent. Without one it is the bubble's colour, dark enough for white words. */
export function Cover({ bubble, photoUri }: { bubble: Pick<Dressed, 'id' | 'look'>; photoUri?: string }) {
  const look = bubble.look ?? PLAIN_LOOK;
  const theme = themeOf(bubble.id, look);
  const path = look.cover === 'photo' ? look.photo?.path : undefined;
  const { urls } = useSignedUrls(path ? [path] : []);
  const url = path ? urls[path] : undefined;
  const local = look.cover === 'photo' && photoUri ? { uri: photoUri } : null;
  const source = local ?? (url ? { uri: url, cacheKey: path } : null);
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.deep }]}>
      {source ? <Image cachePolicy="memory-disk" contentFit="cover" source={source} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

// Without its own size the picture would be drawn at the size of one tile. The pattern stops short of the far edges, so
// it is drawn larger than its frame and cut off.
const styles = StyleSheet.create({ frame: { overflow: 'hidden' }, tile: { height: '130%', width: '130%' } });
