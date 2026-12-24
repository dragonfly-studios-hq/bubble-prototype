import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Glass } from './Glass';

/** The app's name inside a Liquid Glass bubble, with a small highlight so it reads as a bubble rather than a pill. */
export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <View style={[styles.lift, { borderRadius: size }]}>
      <Glass tint="rgba(122,92,200,0.14)" style={[styles.bubble, { borderRadius: size }]}>
        <View accessible={false} pointerEvents="none" style={[styles.shine, { height: size * 0.2, left: size * 0.75, top: size * 0.13, width: size * 0.9 }]} />
        <View accessible={false} pointerEvents="none" style={[styles.glint, { height: size * 0.12, right: size * 0.6, top: size * 0.2, width: size * 0.12 }]} />
        <Text accessibilityRole="header" style={[styles.name, { fontSize: size, lineHeight: size * 1.25, paddingHorizontal: size * 0.75, paddingVertical: size * 0.2 }]}>
          bubbled
        </Text>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  lift: { alignSelf: 'flex-start', shadowColor: colors.hero, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.28, shadowRadius: 12 },
  bubble: { borderColor: 'rgba(255,255,255,0.85)', borderWidth: 1.5 },
  shine: { backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 20, position: 'absolute' },
  glint: { backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 20, position: 'absolute' },
  name: { color: colors.ink, fontWeight: '800', letterSpacing: -0.5 },
});
