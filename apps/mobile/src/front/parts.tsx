// The pieces a bubble's own page is drawn with.
import type { Bubble } from '@bubble/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View, type GestureResponderEvent } from 'react-native';
import { steady, type Theme } from '@/looks/looks';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar, SHADES } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import { usePicture } from './pictures';
import { faceOf } from './store';

/** The bubble a page belongs to. */
export type Room = Bubble & { theme: Theme };

/** Each person's candy color, in the order of the avatar shades, so a tea matches the face on it: light mode first, then dark. */
export const TEAS: [string, string][] = [['#ffc7e3', '#a82a72'], ['#bfdcff', '#2450b4'], ['#b5ebe3', '#0c6a60'], ['#ffc9cf', '#b0263f'], ['#dccfff', '#6242c4'], ['#cdeeb4', '#35701f'], ['#ffe59a', '#7a5600']];
export const candyOf = (userId: string, dark: boolean) => TEAS[steady(userId) % SHADES.length]![dark ? 1 : 0];
export const teaOf = (id: string, dark: boolean) => candyOf(faceOf(id).seed, dark);
export function Who({ id, size = 34 }: { id: string; size?: number }) {
  const { name, seed } = faceOf(id);
  return <Avatar initial={initialOf(name)} seed={seed} size={size} />;
}
/** A picture by where it is kept, or one just picked on this phone. */
export const Pic = ({ id, style, fit = 'cover' }: { id: string; style: object; fit?: 'cover' | 'contain' }) => <Kept fit={fit} id={id} key={id} style={style} />;
function Kept({ id, style, fit }: { id: string; style: object; fit: 'cover' | 'contain' }) {
  const { source, failed } = usePicture(id);
  return <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit={fit} onError={failed} source={source} style={[fit === 'cover' && { backgroundColor: colors.wash }, style]} transition={120} />;
}

/** Each bubble's own color, clean and flat, behind the top of its page in the light. */
const TOPS: Record<Theme['key'], string> = { pearl: '#f9c6e6', midnight: '#c2ccff', lagoon: '#a9e8e2', cherry: '#ffb8c8', moss: '#c8edab', butter: '#ffe28c' };

/** The page rising over the bubble's color. In the dark there is no color block, only a little of it at the top. */
export function Sheet({ theme, head, children }: { theme: Theme; head: ReactNode; children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  if (dark) return <Page theme={theme}>{head}{children}</Page>;
  return <View style={{ backgroundColor: TOPS[theme.key], flex: 1 }}>{head}<View style={s.sheet}>{children}</View></View>;
}

/** A plain page with a little of the bubble's color at the top. */
export function Page({ theme, children }: { theme: Theme; children: ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <LinearGradient colors={[`${theme.mine}40`, `${theme.mine}00`]} style={{ height: 300, left: 0, position: 'absolute', right: 0, top: 0 }} />
      {children}
    </View>
  );
}

export function Tap({ label, icon, quiet, veil, onPress, wide, off }: { label: string; veil?: boolean; icon?: string; quiet?: boolean; wide?: boolean; off?: boolean; onPress?(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off }} disabled={off} onPress={onPress} style={({ pressed }) => [s.tap, quiet && (veil ? s.veil : s.quiet), wide && { flex: 1 }, off && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
      {icon ? <Icon name={icon} size={16} color={quiet ? colors.ink : colors.onBrand} /> : null}
      <Text numberOfLines={1} style={[s.tapText, quiet && { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const WORDS = ['Skip it', 'Not for me', 'It’s fine', 'Really good', 'Love it'];
export const wordFor = (n: number) => WORDS[Math.min(4, Math.floor(n / 2.01))]!;

/** Slide for how good it was. The word is for people, the number is for the list. */
export function Slide({ value, onChange, theme }: { value: number; onChange(n: number): void; theme: Theme }) {
  const [w, setW] = useState(0);
  // Swiping anywhere goes back on new iPhones, and would take the page away mid-slide.
  const nav = useNavigation();
  useEffect(() => {
    nav.setOptions({ gestureEnabled: false });
    return () => nav.setOptions({ gestureEnabled: true });
  }, [nav]);
  const at = ({ nativeEvent }: GestureResponderEvent) => w > 30 && onChange(Math.round(Math.min(1, Math.max(0, (nativeEvent.locationX - 14) / (w - 28))) * 20) / 2);
  const left = (value / 10) * Math.max(0, w - 28);
  return (
    <View style={{ gap: 2 }}>
      <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.ink, fontSize: 19, fontWeight: '700' }}>{wordFor(value)}</Text>
        <Text style={{ color: colors.ink, fontSize: 19, fontVariant: ['tabular-nums'], fontWeight: '700' }}>{value.toFixed(1)}</Text>
      </View>
      <View accessible accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} accessibilityLabel="Your rating" accessibilityRole="adjustable" accessibilityValue={{ text: `${value.toFixed(1)}, ${wordFor(value)}` }} onAccessibilityAction={(e) => onChange(Math.min(10, Math.max(0, value + (e.nativeEvent.actionName === 'increment' ? 0.5 : -0.5))))} onLayout={(e) => setW(e.nativeEvent.layout.width)} onMoveShouldSetResponder={() => true} onResponderGrant={at} onResponderMove={at} onResponderTerminationRequest={() => false} onStartShouldSetResponder={() => true} style={{ height: 44, justifyContent: 'center' }}>
        <View pointerEvents="none" style={{ backgroundColor: colors.wash, borderRadius: 4, height: 8, overflow: 'hidden' }}>
          <View style={{ backgroundColor: theme.mine, height: 8, width: left + 14 }} />
        </View>
        <View pointerEvents="none" style={{ backgroundColor: '#fff', borderColor: theme.mine, borderRadius: 14, borderWidth: 7, height: 28, left, position: 'absolute', width: 28 }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: 36, borderTopRightRadius: 36, flex: 1, marginTop: 14, overflow: 'hidden', paddingTop: 8 },
  tap: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 21, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 42, paddingHorizontal: 18 },
  quiet: { backgroundColor: colors.wash },
  veil: { backgroundColor: colors.veil },
  tapText: { color: colors.onBrand, fontSize: 15, fontWeight: '700' },
});
