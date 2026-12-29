// TRIAL: what the cards are made of, while the group picks. Candy is the pick so far.
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Drift } from './Drift';
import { filmOf } from './looks';

export const CARD_LOOKS = { candy: 'Candy', soap: 'Soap film', pop: 'Bubbles you can pop' } as const;
export type CardLook = keyof typeof CARD_LOOKS;
/** Which card it is. Candy gives each its own color: light mode first, then dark. */
export type CardKind = 'home' | 'plan' | 'list' | 'lore';
export const CANDY: Record<CardKind, [string, string]> = { home: ['#dccfff', '#6242c4'], plan: ['#d6c8ff', '#6242c4'], list: ['#bfdcff', '#2450b4'], lore: ['#bcebdb', '#0c6a60'] };

const file = () => new File(Paths.document, 'trial-cards.txt');
let look: CardLook | null = null;
const heard = new Set<() => void>();
function read(): CardLook {
  if (look) return look;
  const kept = file().exists ? file().textSync().trim() : '';
  return (look = kept in CARD_LOOKS ? (kept as CardLook) : 'candy');
}
export function setCardLook(next: CardLook) {
  look = next;
  if (!file().exists) file().create();
  file().write(next);
  heard.forEach((tell) => tell());
}
export const useCardLook = () => useSyncExternalStore((tell) => { heard.add(tell); return () => heard.delete(tell); }, read);

/** A card that gives a little when you press it, then springs back. */
export function Squish({ children, style, onPress, onLongPress, disabled, button, hint }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?(): void; onLongPress?(): void; disabled?: boolean; button?: boolean; hint?: string }) {
  const [at] = useState(() => new Animated.Value(1));
  const to = (toValue: number) => Animated.spring(at, { toValue, friction: 4, tension: 160, useNativeDriver: true }).start();
  return (
    <Animated.View style={{ transform: [{ scale: at }] }}>
      <Pressable accessibilityHint={hint} accessibilityRole={button ? 'button' : undefined} accessible={button ? undefined : false} disabled={disabled} onLongPress={onLongPress} onPress={onPress} onPressIn={() => to(0.96)} onPressOut={() => to(1)} style={style}>{children}</Pressable>
    </Animated.View>
  );
}

const SPOTS = { low: [[-18, -22, 84], [14, 65, 24], [66, 44, 15]], high: [[-18, -22, 104], [92, 14, 42], [70, 66, 20]], home: [[-26, -26, 78], [10, 58, 20]], welcome: [[-34, -30, 150], [92, 22, 44], [22, 118, 30]] } as const;
/** Real soap bubbles floating in the corner of a card. Tap one and it pops, then a new one grows back. */
export function Pops({ seed, spot = 'low' }: { seed: string; spot?: keyof typeof SPOTS }) {
  const welcome = spot === 'welcome';
  if (useCardLook() !== 'pop' && !welcome) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {SPOTS[spot].map(([right, edge, size], i) => (
        <Drift key={i} turn={i} style={{ height: size, position: 'absolute', right, width: size, ...(spot === 'high' || welcome ? { top: edge } : { bottom: edge }) }}><Pop seed={`${seed}${i}`} /></Drift>
      ))}
    </View>
  );
}

function Pop({ seed }: { seed: string }) {
  const [at] = useState(() => new Animated.Value(1));
  const pop = () => Animated.sequence([
    Animated.timing(at, { toValue: 2, duration: 130, useNativeDriver: true }),
    Animated.timing(at, { toValue: 0, duration: 0, useNativeDriver: true }),
    Animated.delay(1400),
    Animated.spring(at, { toValue: 1, friction: 4, useNativeDriver: true }),
  ]).start();
  return (
    <Animated.View style={{ flex: 1, opacity: at.interpolate({ inputRange: [0, 0.4, 1, 2], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }), transform: [{ scale: at.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 1.35] }) }] }}>
      <Pressable accessible={false} onPress={pop} style={{ flex: 1 }}><Image source={filmOf(seed)} style={StyleSheet.absoluteFill} /></Pressable>
    </Animated.View>
  );
}
