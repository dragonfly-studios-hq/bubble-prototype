import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { commonLine } from './rules';

type Props = { name: string; common: number };

/** Two circles, you and them, and the bubbles in between. Only what you share is counted: what else they are in is theirs. */
export function Venn({ name, common }: Props) {
  return (
    <View accessible accessibilityLabel={`You and ${name}. ${commonLine(common)}`} style={styles.wrap}>
      <View style={styles.circles}>
        <View style={[styles.circle, styles.you]} />
        <View style={[styles.circle, styles.them]} />
        <View pointerEvents="none" style={styles.middle}>
          <Text style={styles.count}>{common}</Text>
        </View>
      </View>
      <View style={styles.names}>
        <Text numberOfLines={1} style={styles.name}>
          You
        </Text>
        <Text numberOfLines={1} style={styles.name}>
          {name}
        </Text>
      </View>
      <Text style={styles.caption}>{commonLine(common)}</Text>
    </View>
  );
}

const SIZE = 112;
const OVERLAP = 36;

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8 },
  circles: { height: SIZE, width: SIZE * 2 - OVERLAP },
  circle: { borderRadius: SIZE / 2, borderWidth: 2, height: SIZE, position: 'absolute', top: 0, width: SIZE },
  you: { backgroundColor: 'rgba(125, 112, 138, 0.16)', borderColor: colors.line, left: 0 },
  them: { backgroundColor: 'rgba(160, 120, 200, 0.2)', borderColor: colors.line, right: 0 },
  middle: { alignItems: 'center', bottom: 0, justifyContent: 'center', left: SIZE - OVERLAP, position: 'absolute', right: SIZE - OVERLAP, top: 0 },
  count: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  names: { flexDirection: 'row', justifyContent: 'space-between', width: SIZE * 2 - OVERLAP },
  name: { color: colors.ink, fontSize: 15, fontWeight: '600', maxWidth: SIZE },
  caption: { color: colors.quiet, fontSize: 14 },
});
