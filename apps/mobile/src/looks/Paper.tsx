import { StyleSheet, useColorScheme, View } from 'react-native';

import { CANDY, useCardLook, type CardKind } from './cardLook';
import { Living } from './Living';
import { themeOf, type Dressed } from './looks';


const styles = StyleSheet.create({ rim: { borderColor: 'rgba(255,255,255,0.38)', borderRadius: 26, borderWidth: 1.5 } });

/** What a card is made of: one flat candy color for each kind of card. The other looks use the bubble's own color, deep in the dark and pale in the light. `pale` swaps the light one. */
export function Paper({ bubble, pale, kind = 'plan' }: { bubble: Pick<Dressed, 'id' | 'look'>; pale?: string; kind?: CardKind }) {
  const dark = useColorScheme() === 'dark';
  const theme = themeOf(bubble.id, bubble.look);
  const card = useCardLook();
  const base = dark ? theme.deep : (pale ?? theme.pale);
  if (card === 'candy') return <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: CANDY[kind][dark ? 1 : 0] }]} />;
  if (card === 'soap')
    return (
      <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]}>
        <Living kind="film" strength="card" theme={theme} />
        <View style={[StyleSheet.absoluteFill, styles.rim]} />
      </View>
    );
  return <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base }]} />;
}
