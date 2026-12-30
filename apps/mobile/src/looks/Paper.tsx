import { StyleSheet, useColorScheme, View } from 'react-native';

import { CANDY, type CardKind } from './cardLook';

/** What a card is made of: one flat candy color for each kind of card. */
export function Paper({ kind = 'plan' }: { kind?: CardKind }) {
  const dark = useColorScheme() === 'dark';
  return <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: CANDY[kind][dark ? 1 : 0] }]} />;
}
