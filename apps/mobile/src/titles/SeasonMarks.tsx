import { StyleSheet, View } from 'react-native';

import type { Dressed } from '@/looks/looks';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';

/** A season as eight small bubbles. The weeks you got together fill in; the others stay clear. */
export function SeasonMarks({ bubble, marks, night, size = 30 }: { bubble: Pick<Dressed, 'id' | 'look'>; marks: (boolean | null)[]; night?: boolean; size?: number }) {
  const met = marks.filter(Boolean).length;
  const gone = marks.filter((mark) => mark !== null).length;
  return (
    <View accessible accessibilityLabel={`Got together in ${met} of ${gone} ${gone === 1 ? 'week' : 'weeks'}${gone < marks.length ? ' so far' : ''}`} style={styles.row}>
      {marks.map((mark, week) =>
        mark ? (
          <SoapBubble key={week} bubble={bubble} size={size} />
        ) : (
          <View
            key={week}
            style={[styles.clear, { borderRadius: size / 2, height: size - 4, width: size - 4 }, night && styles.night, mark === null && styles.ahead]}
          />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  clear: { borderColor: colors.line, borderWidth: 1.5, margin: 2 },
  night: { borderColor: 'rgba(255,255,255,0.7)' },
  ahead: { opacity: 0.35 },
});
