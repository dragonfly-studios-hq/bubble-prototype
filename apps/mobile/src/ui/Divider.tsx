import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme';

/** A hairline between rows. `inset` starts it after a leading avatar. */
export function Divider({ inset = 0 }: { inset?: number }) {
  return <View accessible={false} style={[styles.line, { marginLeft: inset }]} />;
}

const styles = StyleSheet.create({
  line: { backgroundColor: colors.edge, height: StyleSheet.hairlineWidth },
});
