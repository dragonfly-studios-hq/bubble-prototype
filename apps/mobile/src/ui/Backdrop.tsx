import type { BubbleBackdrop } from '@bubble/shared';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Living, type FilmStrength } from '@/looks/Living';
import { THEMES, type Theme } from '@/looks/looks';
import { colors, radius } from '@/theme';

/** The page behind every tab: soap film draining down from the top. Inside a bubble, `moving` is whichever one the group picked. */
export function Backdrop({ children, theme = THEMES[0]!, moving, film = 'quiet' }: { children: ReactNode; theme?: Theme; moving?: BubbleBackdrop; /** How much of the film shows outside a bubble. */ film?: FilmStrength }) {
  return (
    <View style={styles.fill}>
      <Living kind={moving ?? 'film'} theme={theme} strength={moving ? 'full' : film} />
      {children}
    </View>
  );
}

/** A card of rows. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.canvas },
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
});
