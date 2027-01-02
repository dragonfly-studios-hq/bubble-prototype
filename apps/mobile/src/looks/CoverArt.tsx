import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { Cover, Grain } from './Cover';
import { filmOf, PLAIN_LOOK, themeOf, type Dressed } from './looks';

/** A bubble's cover, filling its parent: its own photo, or its colours under a soap film when it has none. */
export function CoverArt({ bubble, photoUri }: { bubble: Pick<Dressed, 'id' | 'look'>; /** A cover not uploaded yet. */ photoUri?: string }) {
  const look = bubble.look ?? PLAIN_LOOK;
  const theme = themeOf(bubble.id, look);
  const pictured = look.cover === 'photo' && !!(photoUri ?? look.photo);
  return (
    <View accessible={false} pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pictured ? (
        <>
          <Cover bubble={bubble} photoUri={photoUri} />
          {look.grain ? <Grain strength={0.2} /> : null}
        </>
      ) : (
        <>
          <LinearGradient colors={[theme.a, theme.b]} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
          <Image contentFit="cover" source={filmOf(bubble.id)} style={[StyleSheet.absoluteFill, styles.film]} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ film: { opacity: 0.55 } });
