import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { CANDY, useCardLook, type CardKind } from './cardLook';
import { Grain } from './Cover';
import { Living } from './Living';
import { themeOf, type Dressed } from './looks';

const DARK = ['rgba(255,255,255,0.1)', 'rgba(14,11,17,0.12)', 'rgba(14,11,17,0.62)'] as const;
const LIGHT = ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.1)', 'rgba(23,19,27,0.1)'] as const;

const styles = StyleSheet.create({ rim: { borderColor: 'rgba(255,255,255,0.38)', borderRadius: 26, borderWidth: 1.5 } });

/** What a card is made of: the bubble's colour with light falling off it, and film grain. Deep in the dark and pale in the light, so words on it are `colors.ink`. `pale` swaps the light color. */
export function Paper({ bubble, pale, kind = 'plan' }: { bubble: Pick<Dressed, 'id' | 'look'>; pale?: string; kind?: CardKind }) {
  const dark = useColorScheme() === 'dark';
  const theme = themeOf(bubble.id, bubble.look);
  const card = useCardLook();
  const base = dark ? theme.deep : (pale ?? theme.pale);
  if (card === 'candy') return <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: CANDY[kind][dark ? 1 : 0] }]} />;
  if (card === 'pop') return <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]} />;
  if (card === 'soap')
    return (
      <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]}>
        <Living kind="film" strength="card" theme={theme} />
        <View style={[StyleSheet.absoluteFill, styles.rim]} />
      </View>
    );
  return (
    <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]}>
      <LinearGradient colors={dark ? DARK : LIGHT} end={{ x: 0.75, y: 1 }} start={{ x: 0.2, y: 0 }} style={StyleSheet.absoluteFill} />
      <Grain strength={dark ? 0.5 : 0.42} />
    </View>
  );
}
