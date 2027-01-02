// Answering a question by recommending something: what it was, how good, and the list it joins.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Five } from './Bubbles';

const INK = '#7b4f0a';
const WASH = '#fff4d6';

export type Recommendation = { thing: string; list: string; score: number; text: string };

export function Recommend({ lists, suggested, onSend, onClose }: { lists: string[]; suggested: string; onSend(rec: Recommendation): Promise<boolean>; onClose(): void }) {
  const [thing, setThing] = useState('');
  const [text, setText] = useState('');
  const [n, setN] = useState(0);
  const [list, setList] = useState(lists.includes(suggested) ? suggested : '');
  const [busy, setBusy] = useState(false);
  const name = thing.trim();
  const ready = name.length > 0 && n > 0 && !busy;
  const close = lists.find((one) => one.toLowerCase() === list.trim().toLowerCase());
  async function send() {
    if (!ready) return;
    setBusy(true);
    const ok = await onSend({ thing: name, list: (close ?? list).trim(), score: n, text: text.trim() });
    setBusy(false);
    if (ok) onClose();
  }
  return (
    <View style={s.card}>
      <View style={s.head}>
        <Icon name="star.fill" size={20} color={INK} />
        <Text style={s.title}>Recommend something</Text>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={12} onPress={onClose}><Icon name="xmark" size={17} color={INK} /></Pressable>
      </View>
      <TextInput accessibilityLabel="What are you recommending?" autoFocus maxLength={80} onChangeText={setThing} placeholder="What are you recommending?" placeholderTextColor={colors.onPaper} returnKeyType="next" style={s.field} value={thing} />
      <Five ink={INK} onChange={setN} value={n} />
      <TextInput accessibilityLabel="Why?" maxLength={500} onChangeText={setText} placeholder="Why do you love it? (optional)" placeholderTextColor={colors.onPaper} returnKeyType="done" style={s.field} value={text} />
      <Text style={s.label}>Add it to a list</Text>
      <View style={s.chips}>
        {lists.map((one) => <Pressable accessibilityRole="button" accessibilityState={{ selected: list === one }} key={one} onPress={() => setList(list === one ? '' : one)} style={[s.chip, list === one && s.chipOn]}><Text style={[s.chipText, list === one && { color: '#ffffff' }]}>{one}</Text></Pressable>)}
      </View>
      <TextInput accessibilityLabel="Start a new list" maxLength={40} onChangeText={setList} placeholder={lists.length > 0 ? 'Or start a new list' : 'Start a list'} placeholderTextColor={colors.onPaper} returnKeyType="done" style={s.field} value={lists.includes(list) ? '' : list} />
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => void send()} style={[s.send, !ready && { opacity: 0.4 }]}>
        <Text style={s.sendText}>{busy ? 'Sending' : 'Send recommendation'}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: WASH, borderRadius: 24, gap: 12, padding: 16 },
  head: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  title: { color: INK, flex: 1, fontSize: 17, fontWeight: '800' },
  field: { backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 14, color: colors.paperInk, fontSize: 17, fontWeight: '600', height: 46, paddingHorizontal: 14 },
  label: { color: INK, fontSize: 14, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 18, height: 36, justifyContent: 'center', paddingHorizontal: 14 },
  chipOn: { backgroundColor: INK },
  chipText: { color: INK, fontSize: 15, fontWeight: '700' },
  send: { alignItems: 'center', backgroundColor: INK, borderRadius: 24, height: 48, justifyContent: 'center' },
  sendText: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
});
