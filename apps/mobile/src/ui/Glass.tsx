import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius } from '@/theme';

type GlassProps = { children?: ReactNode; style?: StyleProp<ViewStyle>; interactive?: boolean; tint?: string };

/** A Liquid Glass surface on iOS 26 and later; a soft white card with a hairline edge elsewhere. */
export function Glass({ children, style, interactive, tint }: GlassProps) {
  if (!isLiquidGlassAvailable()) return <View style={[styles.fallback, style]}>{children}</View>;
  return (
    <GlassView glassEffectStyle="regular" isInteractive={interactive} tintColor={tint} style={[styles.glass, style]}>
      {children}
    </GlassView>
  );
}

/** The wash behind every tab. Glass needs something to refract, and a flat canvas gives it nothing. */
export function Backdrop({ children }: { children: ReactNode }) {
  return (
    <View style={styles.fill}>
      <LinearGradient
        colors={['#e9defa', '#f3ecfb', colors.canvas]}
        locations={[0, 0.35, 0.75]}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.canvas },
  glass: { borderRadius: radius.card, overflow: 'hidden' },
  fallback: {
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderColor: colors.edge,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
  },
});
