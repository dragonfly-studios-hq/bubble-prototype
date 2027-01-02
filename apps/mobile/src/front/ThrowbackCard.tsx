// From the bubble's own past: a line or an album from a while ago, put back in front of everyone.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/ui/Icon';
import { Pic, Who } from './parts';
import { useGo } from './shared';
import { howLong, type Throwback } from './throwback';

const INK = '#3b4a9c';
const WASH = '#e3e8ff';

export function ThrowbackCard({ one }: { one: Throwback }) {
  const { go } = useGo();
  const open = one.albumId ? () => go({ s: 'album', x: one.albumId }) : undefined;
  return (
    <Pressable accessibilityHint={open ? 'Opens the album' : undefined} accessibilityRole={open ? 'button' : 'text'} disabled={!open} onPress={open} style={s.card}>
      {one.photo ? <><Pic id={one.photo} style={StyleSheet.absoluteFill} /><View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,11,17,0.38)' }]} /></> : null}
      <View style={s.inside}>
        <View style={s.label}><Icon name="clock.arrow.circlepath" size={15} color={INK} /><Text style={s.labelText}>Throwback · {howLong(one.at)}</Text></View>
        <Text style={[s.words, one.photo ? { color: '#ffffff' } : null]}>{one.text}</Text>
        {one.by ? <View style={{ flexDirection: 'row' }}><Who id={one.by} size={22} /></View> : null}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: WASH, borderRadius: 26, minHeight: 120, overflow: 'hidden' },
  inside: { gap: 10, justifyContent: 'flex-end', minHeight: 120, padding: 18 },
  label: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#ffffffd9', borderRadius: 15, flexDirection: 'row', gap: 6, height: 30, paddingHorizontal: 11 },
  labelText: { color: INK, fontSize: 13, fontWeight: '700' },
  words: { color: INK, fontSize: 26, fontWeight: '800', letterSpacing: -0.7, lineHeight: 31 },
});
