import { Image } from 'expo-image';
import { StyleSheet, useColorScheme, View } from 'react-native';

import type { Theme } from './looks';

const GLOW = require('../../assets/looks/glow.png');

/** Two soft pools of a theme's colour behind a screen. */
export function Glows({ theme }: { theme: Theme }) {
  const opacity = useColorScheme() === 'dark' ? 0.34 : 0.4;
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, { opacity }]}>
      <Image contentFit="fill" source={GLOW} style={styles.top} tintColor={theme.a} />
      <Image contentFit="fill" source={GLOW} style={styles.bottom} tintColor={theme.b} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  top: { height: 560, position: 'absolute', right: -240, top: -280, width: 620 },
  bottom: { bottom: -120, height: 620, left: -300, position: 'absolute', width: 620 },
});
