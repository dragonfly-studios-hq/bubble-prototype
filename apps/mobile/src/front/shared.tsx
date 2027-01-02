// Moving between a bubble's screens, the bar at the bottom, and styles they share.
import type { ReportTarget } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { colors, plain } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Tap, Who } from './parts';
import { ME, nameOf, removePost, type Post, type Reply } from './store';

/** Which screen (s), what kind (k) and which one (x). */
export type Params = { s?: string; k?: string; x?: string };

export function useGo() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  return {
    go: (params: Params) => router.push({ pathname: '/front/[id]', params: { ...params, id } }),
    back: () => (router.canGoBack() ? router.back() : router.replace('/')),
    about: () => router.push({ pathname: '/bubble/[id]', params: { id } }),
    plans: () => router.push({ pathname: '/plans', params: { bubbleId: id } }),
    plan: (eventId: string) => router.push({ pathname: '/event/[eventId]', params: { eventId } }),
    person: (userId: string) => userId !== ME && router.push({ pathname: '/person/[userId]', params: { userId } }),
  };
}

type Option = { label: string; run(): void; danger?: boolean };
export function menu(options: Option[], title?: string) {
  const danger = options.findIndex((o) => o.danger);
  ActionSheetIOS.showActionSheetWithOptions({ title, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, ...(danger >= 0 ? { destructiveButtonIndex: danger } : {}) }, (i) => options[i]?.run());
}

/** Press and hold a post for what you can do with it. */
export function postMenu(room: string, post: Post, { go, plan }: ReturnType<typeof useGo>, report: (target: ReportTarget) => void, after?: () => void) {
  const { eventId } = post;
  menu([
    ...(post.itemId && !after ? [{ label: 'Reply', run: () => go({ s: 'post', x: post.id }) }] : []),
    ...(eventId ? [{ label: post.by === ME ? 'Change or cancel the plan' : 'More about the plan', run: () => plan(eventId) }] : []),
    ...(post.by === ME ? [] : [{ label: 'Report', run: () => report({ postId: post.id }) }]),
    ...(post.canRemove ? [{ label: 'Delete', danger: true, run: () => Alert.alert('Delete this post?', 'The replies go with it.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { after?.(); void removePost(room, post.id); } }]) }] : []),
  ]);
}

export function Fade({ height = 120 }: { height?: number }) {
  const base = plain(colors.canvas, useColorScheme() === 'dark' ? 'dark' : 'light');
  return <LinearGradient colors={[`${base}00`, base]} locations={[0, 0.6]} pointerEvents="none" style={{ bottom: 0, height, left: 0, position: 'absolute', right: 0 }} />;
}

export const Back = ({ onPress, center }: { onPress(): void; center?: boolean }) => (
  <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={onPress} style={{ alignItems: center ? 'center' : 'flex-start', height: 44, justifyContent: 'center', width: 44 }}><Icon name="chevron.left" size={20} color={colors.ink} /></Pressable>
);

export const Said = ({ reply, size = 22 }: { reply: Reply; size?: number }) => (
  <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 9 }}>
    <Who id={reply.by} size={size} />
    <View style={{ flex: 1, gap: 8 }}>
      <Text style={[t.said, { paddingTop: (size - 21) / 2 }]}><Text style={{ fontWeight: '700' }}>{nameOf(reply.by)}</Text>  {reply.text}</Text>
      {reply.rec ? (
        <View accessibilityLabel={`Recommends ${reply.rec.title}, ${reply.rec.n} out of 5${reply.rec.list ? `, in ${reply.rec.list}` : ''}`} accessible style={{ alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#fff4d6', borderRadius: 16, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 7 }}>
          <Icon name="star.fill" size={14} color="#b7791f" />
          <Text style={{ color: '#7b4f0a', fontSize: 15, fontWeight: '700' }}>{reply.rec.title}</Text>
          <Text style={{ color: '#7b4f0a', fontSize: 15, fontVariant: ['tabular-nums'] }}>{reply.rec.n}/5</Text>
          {reply.rec.list ? <Text style={{ color: '#a16207', fontSize: 13 }}>· {reply.rec.list}</Text> : null}
        </View>
      ) : null}
    </View>
  </View>
);

/** A field and a send button. */
export function SayBar({ hint, onSend }: { hint: string; onSend(text: string): Promise<boolean> }) {
  const [text, setText] = useState('');
  const ready = text.trim().length > 0;
  const send = () => {
    if (!ready) return;
    const words = text.trim();
    setText('');
    // Words that didn't make it come back, unless something new is being written.
    void onSend(words).then((ok) => !ok && setText((now) => now || words));
  };
  return (
    <View style={t.say}>
      <TextInput accessibilityLabel={hint} maxLength={1000} multiline onChangeText={setText} placeholder={hint} placeholderTextColor={colors.quiet} style={t.sayInput} value={text} />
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

export const None = ({ title, text, action, onAction }: { title: string; text: string; action?: string; onAction?(): void }) => (
  <View style={t.none}><Text style={t.section}>{title}</Text><Text style={[t.body, { color: colors.quiet, textAlign: 'center' }]}>{text}</Text>{action ? <View style={{ paddingTop: 10 }}><Tap label={action} onPress={onAction} /></View> : null}</View>
);
export const Chip = ({ label, on, icon, onPress }: { label: string; on: boolean; icon?: string; onPress(): void }) => (
  <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={[t.chip, on && t.chipOn]}>
    {icon ? <Icon name={icon} size={15} color={on ? colors.onBrand : colors.ink} /> : null}
    <Text style={[t.chipText, on && { color: colors.onBrand }]}>{label}</Text>
  </Pressable>
);
