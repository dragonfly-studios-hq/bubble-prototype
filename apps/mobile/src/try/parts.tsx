// TRIAL: the pieces the new bubble is drawn with.
import type { BubbleLook } from '@bubble/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Image as Asset, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { PLAIN_LOOK, steady, THEMES, type Theme } from '@/looks/looks';
import { SoapBubble } from '@/looks/SoapBubble';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar, SHADES } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';

export const PHOTOS: Record<string, number> = {
  s1: require('../../assets/try/s1.jpg'), s2: require('../../assets/try/s2.jpg'), s3: require('../../assets/try/s3.jpg'), s4: require('../../assets/try/s4.jpg'),
  s5: require('../../assets/try/s5.jpg'), s6: require('../../assets/try/s6.jpg'), s7: require('../../assets/try/s7.jpg'), s8: require('../../assets/try/s8.jpg'),
  s9: require('../../assets/try/s9.jpg'), s10: require('../../assets/try/s10.jpg'), s11: require('../../assets/try/s11.jpg'),
  falls: require('../../assets/try/falls.jpg'), dune: require('../../assets/try/dune.jpg'), disc: require('../../assets/try/disc.jpg'),
};

export type Room = { name: string; theme: Theme; look: BubbleLook; id: string; photo?: string };
const room = (id: string, name: string, key: string, photo?: string): Room => ({ id, name, photo, theme: THEMES.find((t) => t.key === key)!, look: { ...PLAIN_LOOK, theme: key as 'cherry', cover: photo ? 'photo' : null } });
export const ROOMS: Record<string, Room> = {
  friends: room('fifth', 'Fifth Floor', 'cherry', 'disc'),
  parents: room('maple', 'Maple Street Parents', 'butter'),
  league: room('league', 'Sunday League', 'moss'),
};

const SEEDS: Record<string, string> = { Mira: '1', Dev: '2', Zoe: '4', Theo: '6', Kabir: '5', You: '3' };
/** Each person's candy color, in the order of the avatar shades, so a tea matches the face on it: light mode first, then dark. */
const TEAS: [string, string][] = [['#ffc7e3', '#a82a72'], ['#bfdcff', '#2450b4'], ['#b5ebe3', '#0c6a60'], ['#ffc9cf', '#b0263f'], ['#dccfff', '#6242c4'], ['#cdeeb4', '#35701f'], ['#ffe59a', '#7a5600']];
export const teaOf = (name: string, dark: boolean) => TEAS[steady(SEEDS[name] ?? name) % SHADES.length]![dark ? 1 : 0];
export const Who = ({ name, size = 34 }: { name: string; size?: number }) => <Avatar initial={initialOf(name)} seed={SEEDS[name] ?? name} size={size} />;
export const Pic = ({ id, style }: { id: string; style: object }) => <Image contentFit="cover" source={PHOTOS[id] ?? { uri: id }} style={style} />;
export const Ball = ({ of, size }: { of: Room; size: number }) => <SoapBubble bubble={of} size={size} photoUri={of.photo ? Asset.resolveAssetSource(PHOTOS[of.photo]!)?.uri : undefined} />;

/** A plain page with a little of the bubble's color at the top. The background is not picked yet, so it stays out of the way. */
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
  tap: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 21, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 42, paddingHorizontal: 18 },
  quiet: { backgroundColor: colors.wash },
  veil: { backgroundColor: colors.veil },
  tapText: { color: colors.onBrand, fontSize: 15, fontWeight: '700' },
});
