// What the cards are made of: one flat candy color each, and a little give when pressed.
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { DARK } from '@/dark';
import { Drift } from './Drift';
import { filmOf } from './looks';

/** Which card it is. Each has its own color: light mode first, then dark. */
export type CardKind = 'home' | 'plan' | 'list' | 'lore';
export const CANDY: Record<CardKind, [string, string]> = { home: ['#dccfff', DARK.home], plan: ['#d6c8ff', DARK.plan], list: ['#bfdcff', '#bfdcff'], lore: ['#bcebdb', '#bcebdb'] };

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

const SPOTS = [[-34, -30, 150], [82, 88, 32], [22, 118, 30]] as const;
/** Real soap bubbles floating in the corner of a card. Tap one and it pops, then a new one grows back. */
export const Pops = ({ seed }: { seed: string }) => (
  <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {SPOTS.map(([right, top, size], i) => <Drift key={i} turn={i} style={{ height: size, position: 'absolute', right, top, width: size }}><Pop seed={`${seed}${i}`} /></Drift>)}
  </View>
);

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
