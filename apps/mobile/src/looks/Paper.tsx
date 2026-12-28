import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { Grain } from './Cover';
import { themeOf, type Dressed } from './looks';

/** What a card is made of: the bubble's deep colour with light falling off it, and film grain. Words on it are white. */
export function Paper({ bubble }: { bubble: Pick<Dressed, 'id' | 'look'> }) {
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: themeOf(bubble.id, bubble.look).deep }]}>
      <LinearGradient colors={['rgba(255,255,255,0.1)', 'rgba(14,11,17,0.12)', 'rgba(14,11,17,0.62)']} end={{ x: 0.75, y: 1 }} start={{ x: 0.2, y: 0 }} style={StyleSheet.absoluteFill} />
      <Grain strength={0.5} />
    </View>
  );
}
