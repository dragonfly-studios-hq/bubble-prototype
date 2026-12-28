import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { Cover, Grain } from './Cover';
import { filmOf, type Dressed } from './looks';

/** A bubble drawn as a real one: its cover inside, a soap film over it. Decorative, so the control around it carries the name. */
export function SoapBubble({ bubble, size = 54, news = false, photoUri }: { bubble: Pick<Dressed, 'id' | 'look'>; size?: number; news?: boolean; /** A cover not uploaded yet. */ photoUri?: string }) {
  const lines = useLines();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: size, width: size }}>
      <View style={[styles.inside, { borderRadius: size }]}>
        <Cover bubble={bubble} photoUri={photoUri} />
        {bubble.look?.grain ? <Grain strength={0.26} /> : null}
      </View>
      <Image source={filmOf(bubble.id)} style={StyleSheet.absoluteFill} />
      {news ? <View style={[styles.news, lines.cutout]} testID="news" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { bottom: '5%', left: '5%', overflow: 'hidden', position: 'absolute', right: '5%', top: '5%' },
  news: { backgroundColor: colors.brand, borderRadius: 8, borderWidth: 2.5, height: 15, position: 'absolute', right: 0, top: 0, width: 15 },
});
