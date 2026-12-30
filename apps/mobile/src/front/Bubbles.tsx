// Ratings, in soap bubbles: five to tap or slide across, and small ones wherever a rating shows.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { FILMS } from '@/looks/looks';
import { colors } from '@/theme';

const WORDS = ['Skip it', 'Not for me', 'It’s fine', 'Really good', 'Love it'];
export const wordFor = (n: number) => WORDS[Math.min(5, Math.max(1, Math.round(n))) - 1]!;
/** 4.6, and 5 rather than 5.0. */
export const points = (n: number) => String(Number(n.toFixed(1)));

/** One bubble. Full ones have color inside, and empty ones are only their film. */
function Soap({ size, full = true, film = 0 }: { size: number; full?: boolean; film?: number }) {
  return (
    <View style={{ height: size, width: size }}>
      {full ? <LinearGradient colors={['#ff8cc6', '#a98bff', '#5fc3ff']} end={{ x: 0.9, y: 1 }} start={{ x: 0.1, y: 0 }} style={[s.inside, { borderRadius: size }]} /> : <View style={[s.inside, s.empty, { borderRadius: size }]} />}
      <Image source={FILMS[film % FILMS.length]} style={[StyleSheet.absoluteFill, !full && { opacity: 0.45 }]} />
    </View>
  );
}

/** Pops a little as it fills. */
function Popping({ full, size, film }: { full: boolean; size: number; film: number }) {
  const [scale] = useState(() => new Animated.Value(1));
  const was = useRef(full);
  useEffect(() => {
    if (full && !was.current) {
      scale.setValue(0.72);
      Animated.spring(scale, { friction: 4, tension: 160, toValue: 1, useNativeDriver: true }).start();
    }
    was.current = full;
  }, [full, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}><Soap film={film} full={full} size={size} /></Animated.View>;
}

/** Tap a bubble, or slide across them. Zero is not rated yet. */
export function Five({ value, onChange, ink = colors.ink }: { value: number; onChange(n: number): void; ink?: string }) {
  const [w, setW] = useState(0);
  // Swiping anywhere goes back on new iPhones, and would take the page away mid-slide.
  const nav = useNavigation();
  useEffect(() => {
    nav.setOptions({ gestureEnabled: false });
    return () => nav.setOptions({ gestureEnabled: true });
  }, [nav]);
  const size = Math.min(56, Math.max(0, (w - 32) / 5));
  const pick = (n: number) => onChange(Math.min(5, Math.max(1, n)));
  const at = ({ nativeEvent }: GestureResponderEvent) => w > 0 && pick(Math.ceil((nativeEvent.locationX / w) * 5));
  return (
    <View style={{ gap: 8 }}>
      <View accessible accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} accessibilityLabel="Your rating" accessibilityRole="adjustable" accessibilityValue={{ text: value ? `${value} of 5, ${wordFor(value)}` : 'Not rated yet' }} onAccessibilityAction={(e) => pick(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))} onLayout={(e) => setW(e.nativeEvent.layout.width)} onMoveShouldSetResponder={() => true} onResponderGrant={at} onResponderMove={at} onResponderTerminationRequest={() => false} onStartShouldSetResponder={() => true}>
        <View pointerEvents="none" style={{ flexDirection: 'row', height: 58 }}>
          {[1, 2, 3, 4, 5].map((n) => <View key={n} style={s.slot}>{size > 0 ? <Popping film={n} full={n <= value} size={size} /> : null}</View>)}
        </View>
      </View>
      <Text style={[s.word, { color: ink }, !value && { fontWeight: '500', opacity: 0.75 }]}>{value ? wordFor(value) : 'How was it?'}</Text>
    </View>
  );
}

/** Five empty ones on a card. One tap is the whole rating, and it leaves swiping back alone. */
export const Quick = ({ onPick }: { onPick(n: number): void }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
    {[1, 2, 3, 4, 5].map((n) => <Pressable accessibilityLabel={`${n} of 5, ${wordFor(n)}`} accessibilityRole="button" hitSlop={5} key={n} onPress={() => onPick(n)} style={({ pressed }) => pressed && { transform: [{ scale: 0.86 }] }}><Soap film={n} full={false} size={50} /></Pressable>)}
  </View>
);

/** Somebody's rating, as five small ones. */
export const Rated = ({ n, size = 15 }: { n: number; size?: number }) => (
  <View accessibilityLabel={`${n} of 5 bubbles`} accessible style={{ flexDirection: 'row', gap: 2 }}>{[1, 2, 3, 4, 5].map((i) => <Soap film={i} full={i <= n} key={i} size={size} />)}</View>
);

/** Everyone's rating together, as a number beside one bubble. */
export function Score({ n, size, color = colors.ink }: { n: number | null; size: number; color?: string }) {
  const shown = n === null ? '–' : points(n);
  return (
    <View accessibilityLabel={n === null ? 'Not rated yet' : `${shown} of 5 bubbles`} accessible style={{ alignItems: 'center', flexDirection: 'row', gap: size * 0.14 }}>
      <Text style={{ color, fontSize: size, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: size * -0.035 }}>{shown}</Text>
      {n === null ? null : <Soap size={size * 0.62} />}
    </View>
  );
}

const s = StyleSheet.create({
  inside: { bottom: '6%', left: '6%', position: 'absolute', right: '6%', top: '6%' },
  empty: { backgroundColor: 'rgba(125, 112, 138, 0.16)' },
  slot: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  word: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
});
