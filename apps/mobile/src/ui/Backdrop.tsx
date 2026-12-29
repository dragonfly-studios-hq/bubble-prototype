import { LinearGradient } from 'expo-linear-gradient';
import type { BubbleBackdrop } from '@bubble/shared';
import type { ReactNode } from 'react';
import { StyleSheet, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';

import { Living, type FilmStrength } from '@/looks/Living';
import { TOPS, THEMES, type Theme } from '@/looks/looks';
import { colors, radius } from '@/theme';

/** The page behind every tab: soap film draining down from the top in the light, one deep color in the dark. Inside a bubble, `moving` is whichever one the group picked. */
export function Backdrop({ children, theme = THEMES[0]!, moving, film = 'quiet' }: { children: ReactNode; theme?: Theme; /** What a host picked for their bubble. Left out, this is a page outside any bubble. */ moving?: BubbleBackdrop | null; /** How much of the film shows outside a bubble. */ film?: FilmStrength }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={styles.fill}>
      {moving === undefined ? dark ? null : <Living kind="film" theme={theme} strength={film} /> : <Setting kind={moving} theme={theme} />}
      {children}
    </View>
  );
}

/** What is behind everything in a bubble: foam, soap film, or just a little of its color at the top. Plain in the dark is only the page. */
export function Setting({ kind, theme }: { kind: BubbleBackdrop | null; theme: Theme }) {
  const dark = useColorScheme() === 'dark';
  if (kind) return <Living kind={kind} theme={theme} />;
  if (dark) return null;
  return <LinearGradient colors={[TOPS[theme.key], `${TOPS[theme.key]}00`]} pointerEvents="none" style={styles.tint} />;
}

/** A card of rows. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.canvas },
  tint: { height: 300, left: 0, position: 'absolute', right: 0, top: 0 },
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
});
