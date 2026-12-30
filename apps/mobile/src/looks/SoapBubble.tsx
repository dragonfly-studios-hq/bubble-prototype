import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { Cover, Grain } from './Cover';
import { filmOf, themeOf, type Dressed } from './looks';

/** A bubble drawn as a real one: its photo inside, or clear with a little of its colour, and a soap film over it. Decorative, so the control around it carries the name. */
export function SoapBubble({ bubble, size = 54, news = false, photoUri, initial }: { bubble: Pick<Dressed, 'id' | 'look'>; size?: number; news?: boolean; /** A cover not uploaded yet. */ photoUri?: string; /** A letter to show inside when there is no photo, so a bare bubble is still told apart. */ initial?: string }) {
  const lines = useLines();
  const look = bubble.look;
  const pictured = look?.cover === 'photo' && !!(photoUri ?? look.photo);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: size, width: size }}>
      {pictured ? (
        <View style={[styles.inside, { borderRadius: size }]}>
          <Cover bubble={bubble} photoUri={photoUri} />
          {look.grain ? <Grain strength={0.26} /> : null}
        </View>
      ) : (
        <View style={[styles.inside, styles.clear, { backgroundColor: themeOf(bubble.id, look).a, borderRadius: size }]} />
      )}
      {!pictured && initial ? (
        <View style={styles.letter}>
          <Text style={[styles.initial, { fontSize: size * 0.4 }]}>{initial}</Text>
        </View>
      ) : null}
      <Image source={filmOf(bubble.id)} style={StyleSheet.absoluteFill} />
      {news ? <View style={[styles.news, lines.cutout]} testID="news" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inside: { bottom: '5%', left: '5%', overflow: 'hidden', position: 'absolute', right: '5%', top: '5%' },
  clear: { opacity: 0.3 },
  letter: { alignItems: 'center', bottom: 0, justifyContent: 'center', left: 0, position: 'absolute', right: 0, top: 0 },
  initial: { color: colors.ink, fontWeight: '700', opacity: 0.75 },
  news: { backgroundColor: colors.brand, borderRadius: 8, borderWidth: 2.5, height: 15, position: 'absolute', right: 0, top: 0, width: 15 },
});
