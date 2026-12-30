// The pieces a bubble's own page is drawn with.
import type { Bubble } from '@bubble/shared';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { steady, TOPS, type Theme } from '@/looks/looks';
import { initialOf } from '@/messages/rules';
import { colors } from '@/theme';
import { Avatar, SHADES } from '@/ui/Avatar';
import { Backdrop } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { usePicture } from './pictures';
import { faceOf } from './store';

/** The bubble a page belongs to. */
export type Room = Bubble & { theme: Theme };

/** Each person's candy color, in the order of the avatar shades, so a tea matches the face on it. The same in light and dark. */
export const TEAS = ['#ffc7e3', '#bfdcff', '#b5ebe3', '#ffc9cf', '#dccfff', '#cdeeb4', '#ffe59a'];
export const candyOf = (userId: string) => TEAS[steady(userId) % SHADES.length]!;
export const teaOf = (id: string) => candyOf(faceOf(id).seed);
export function Who({ id, size = 34 }: { id: string; size?: number }) {
  const { name, seed } = faceOf(id);
  return <Avatar initial={initialOf(name)} seed={seed} size={size} />;
}
/** A picture by where it is kept, or one just picked on this phone. */
export const Pic = ({ id, style, fit = 'cover', blur }: { id: string; style: object; fit?: 'cover' | 'contain'; blur?: number }) => <Kept blur={blur} fit={fit} id={id} key={id} style={style} />;
function Kept({ id, style, fit, blur }: { id: string; style: object; fit: 'cover' | 'contain'; blur?: number }) {
  const { source, failed } = usePicture(id);
  return <Image accessibilityIgnoresInvertColors blurRadius={blur} cachePolicy="disk" contentFit={fit} onError={failed} source={source} style={[fit === 'cover' && { backgroundColor: colors.wash }, style]} transition={120} />;
}

/** The page rising over the bubble's color. In the dark, or over foam or soap film, there is no color block. */
export function Sheet({ room, head, children }: { room: Room; head: ReactNode; children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  if (dark || room.look.backdrop) return <Page room={room}>{head}{children}</Page>;
  return <View style={{ backgroundColor: TOPS[room.theme.key], flex: 1 }}>{head}<View style={s.sheet}>{children}</View></View>;
}

/** A page with whatever its hosts picked behind it. */
export const Page = ({ room, children }: { room: Room; children: ReactNode }) => <Backdrop moving={room.look.backdrop} theme={room.theme}>{children}</Backdrop>;

export function Tap({ label, icon, quiet, veil, onPress, wide, off }: { label: string; /** On a candy card. */ veil?: boolean; icon?: string; quiet?: boolean; wide?: boolean; off?: boolean; onPress?(): void }) {
  const ink = veil ? (quiet ? colors.paperInk : colors.onPaperInk) : quiet ? colors.ink : colors.onBrand;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off }} disabled={off} onPress={onPress} style={({ pressed }) => [s.tap, veil && s.paper, quiet && (veil ? s.veil : s.quiet), wide && { flex: 1 }, off && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}>
      {icon ? <Icon name={icon} size={16} color={ink} /> : null}
      <Text numberOfLines={1} style={[s.tapText, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  sheet: { backgroundColor: colors.canvas, borderTopLeftRadius: 36, borderTopRightRadius: 36, flex: 1, marginTop: 14, overflow: 'hidden', paddingTop: 8 },
  tap: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 21, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 42, paddingHorizontal: 18 },
  quiet: { backgroundColor: colors.wash },
  paper: { backgroundColor: colors.paperInk },
  veil: { backgroundColor: colors.veil },
  tapText: { fontSize: 15, fontWeight: '700' },
});
