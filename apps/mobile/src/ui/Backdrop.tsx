import type { BubbleBackdrop } from '@bubble/shared';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glows } from '@/looks/Glows';
import { Living } from '@/looks/Living';
import { THEMES, type Theme } from '@/looks/looks';
import { colors, radius } from '@/theme';

/** The page behind every tab: near white or near black, with two soft pools of colour. Inside a bubble, `moving` takes their place; `below` is the height of a cover on top of it. */
export function Backdrop({ children, theme = THEMES[0]!, moving, below }: { children: ReactNode; theme?: Theme; moving?: BubbleBackdrop; below?: number }) {
  return (
    <View style={styles.fill}>
      {moving ? <Living below={below} kind={moving} theme={theme} /> : <Glows theme={theme} />}
      {children}
    </View>
  );
}

/** A card of rows. */
export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.canvas },
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
});
