// TRIAL: moving between the screens, the bar at the bottom, and styles they share.
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Who } from './parts';
import { ME, removePost, type Post, type Reply } from './store';

export type Params = { id?: string; s?: string; k?: string; x?: string; y?: string; mode?: string; card?: string };

export function useGo() {
  const router = useRouter();
  const { id } = useLocalSearchParams<Params>();
  return {
    go: (params: Params) => router.push({ pathname: '/try', params: id ? { ...params, id } : params }),
    back: () => (router.canGoBack() ? router.back() : router.replace('/')),
    chat: () => id && router.push({ pathname: '/feed/[id]', params: { id } }),
  };
}

type Option = { label: string; run(): void; danger?: boolean };
export function menu(options: Option[], title?: string) {
  const danger = options.findIndex((o) => o.danger);
  ActionSheetIOS.showActionSheetWithOptions({ title, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, ...(danger >= 0 ? { destructiveButtonIndex: danger } : {}) }, (i) => options[i]?.run());
}

/** Press and hold: keep it as lore, or take your own post down. */
export function postMenu(room: string, post: Post, go: (p: Params) => void, after?: () => void) {
  menu([
    ...(post.kind === 'album' ? [] : [{ label: 'Keep it in Lore', run: () => go({ s: 'line', x: post.title, k: post.by }) }]),
    ...(post.by === ME ? [{ label: 'Delete', danger: true, run: () => Alert.alert('Delete this post?', 'The replies go with it.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { after?.(); removePost(room, post.id); } }]) }] : []),
  ]);
}

export function Fade({ height = 120 }: { height?: number }) {
  const base = useColorScheme() === 'dark' ? '#0e0b11' : '#f8f6fa';
  return <LinearGradient colors={[`${base}00`, base]} locations={[0, 0.6]} pointerEvents="none" style={{ bottom: 0, height, left: 0, position: 'absolute', right: 0 }} />;
}

export const Back = ({ onPress, center }: { onPress(): void; center?: boolean }) => (
  <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={onPress} style={{ alignItems: center ? 'center' : 'flex-start', height: 44, justifyContent: 'center', width: 44 }}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
);

export const Said = ({ reply, size = 22 }: { reply: Reply; size?: number }) => (
  <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 9 }}>
    <Who name={reply.by} size={size} />
    <Text style={[t.said, { paddingTop: (size - 21) / 2 }]}><Text style={{ fontWeight: '700' }}>{reply.by}</Text>  {reply.text}</Text>
  </View>
);

/** A field and a send button. */
export function SayBar({ hint, onSend }: { hint: string; onSend(text: string): void }) {
  const [text, setText] = useState('');
  const ready = text.trim().length > 0;
  const send = () => {
    if (!ready) return;
    onSend(text.trim());
    setText('');
  };
  return (
    <View style={t.say}>
      <TextInput accessibilityLabel={hint} multiline onChangeText={setText} placeholder={hint} placeholderTextColor={colors.quiet} style={t.sayInput} value={text} />
      <Pressable accessibilityLabel="Send" accessibilityRole="button" disabled={!ready} hitSlop={6} onPress={send} style={[t.round, !ready && { opacity: 0.3 }]}><Icon name="arrow.up" size={17} color={colors.onBrand} /></Pressable>
    </View>
  );
}

export const line = StyleSheet.hairlineWidth;
export const t = StyleSheet.create({
  head: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 18 },
  name: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  when: { color: colors.quiet, fontSize: 14 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 23 },
  said: { color: colors.ink, flexShrink: 1, fontSize: 16, lineHeight: 21, marginRight: 'auto' },
  thing: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  score: { color: colors.ink, fontSize: 20, fontVariant: ['tabular-nums'], fontWeight: '700' },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 50, paddingVertical: 9 },
  rule: { borderColor: colors.edge, borderTopWidth: line },
  section: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  big: { color: colors.ink, fontSize: 34, fontWeight: '700', letterSpacing: -1 },
  huge: { color: colors.ink, fontSize: 58, fontVariant: ['tabular-nums'], fontWeight: '700', letterSpacing: -2.5, lineHeight: 62 },
  dock: { backgroundColor: colors.card, borderColor: colors.edge, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: line, padding: 20, paddingTop: 16 },
  say: { alignItems: 'flex-end', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 26, borderWidth: line, flexDirection: 'row', gap: 8, padding: 7, paddingLeft: 18 },
  sayInput: { color: colors.ink, flex: 1, fontSize: 17, maxHeight: 120, minHeight: 38, paddingBottom: 9, paddingTop: 9 },
  round: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  chip: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 19, flexDirection: 'row', gap: 6, height: 38, paddingHorizontal: 15 },
  chipOn: { backgroundColor: colors.brand },
  chipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  input: { color: colors.ink, fontSize: 24, fontWeight: '500', letterSpacing: -0.3, lineHeight: 31, minHeight: 64, padding: 0 },
  none: { alignItems: 'center', gap: 8, paddingHorizontal: 36, paddingTop: 90 },
});

export const None = ({ title, text }: { title: string; text: string }) => (
  <View style={t.none}><Text style={t.section}>{title}</Text><Text style={[t.body, { color: colors.quiet, textAlign: 'center' }]}>{text}</Text></View>
);
export const Chip = ({ label, on, icon, onPress }: { label: string; on: boolean; icon?: string; onPress(): void }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[t.chip, on && t.chipOn]}>
    {icon ? <Icon name={icon} size={15} color={on ? colors.onBrand : colors.ink} /> : null}
    <Text style={[t.chipText, on && { color: colors.onBrand }]}>{label}</Text>
  </Pressable>
);
