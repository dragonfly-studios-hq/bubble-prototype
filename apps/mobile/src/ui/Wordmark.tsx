import { StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';

/** The app's name. */
export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <Text accessibilityRole="header" style={[styles.name, { fontSize: size, lineHeight: size * 1.2 }]}>
      bubbled
    </Text>
  );
}

const styles = StyleSheet.create({ name: { color: colors.ink, fontWeight: '800', letterSpacing: -1.2 } });
