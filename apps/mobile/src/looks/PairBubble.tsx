import { StyleSheet, View } from 'react-native';

import type { Dressed } from './looks';
import { SoapBubble } from './SoapBubble';

type One = Pick<Dressed, 'id' | 'look'>;

/** Two bubbles touching, for a merge. */
export function PairBubble({ first, second, size = 54, news }: { first: One; second: One; size?: number; news?: boolean }) {
  const each = size * 0.68;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height: size, width: size }}>
      <View style={styles.first}>
        <SoapBubble bubble={first} size={each} />
      </View>
      <View style={styles.second}>
        <SoapBubble bubble={second} news={news} size={each} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  first: { left: 0, position: 'absolute', top: 0 },
  second: { bottom: 0, position: 'absolute', right: 0 },
});
