import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { Grain } from './Cover';
import { themeOf, type Dressed } from './looks';

const DARK = ['rgba(255,255,255,0.1)', 'rgba(14,11,17,0.12)', 'rgba(14,11,17,0.62)'] as const;
const LIGHT = ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.1)', 'rgba(23,19,27,0.1)'] as const;

/** What a card is made of: the bubble's colour with light falling off it, and film grain. Deep in the dark and pale in the light, so words on it are `colors.ink`. `pale` swaps the light color. */
export function Paper({ bubble, pale }: { bubble: Pick<Dressed, 'id' | 'look'>; pale?: string }) {
  const dark = useColorScheme() === 'dark';
  const theme = themeOf(bubble.id, bubble.look);
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: dark ? theme.deep : (pale ?? theme.pale) }]}>
      <LinearGradient colors={dark ? DARK : LIGHT} end={{ x: 0.75, y: 1 }} start={{ x: 0.2, y: 0 }} style={StyleSheet.absoluteFill} />
      <Grain strength={dark ? 0.5 : 0.42} />
    </View>
  );
}
