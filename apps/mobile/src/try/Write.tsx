// TRIAL: one box for recs and plans. It works out which one as you write, and one tap changes it.
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateRow, TimeRow, tomorrow } from '@/events/PickerRows';
import { readPlan, titleIdeas } from '@/events/read';
import { toDateString } from '@/events/rules';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Page, Pic, Slide, Tap, type Room } from './parts';
import { headlines, kindOf, known, listOf, sortOf, thingIn, type Kind } from './read';
import { Chip, t, useGo } from './shared';
import { choosePhotos, keepLine, ME, PEOPLE, publish, useData } from './store';

const KINDS: { key: Kind; label: string; icon: string; send: string; ask: string }[] = [
  { key: 'rec', label: 'Rec', icon: 'star', send: 'Post', ask: 'What should everyone try?' },
  { key: 'plan', label: 'Plan', icon: 'calendar', send: 'Post', ask: 'What’s the plan?' },
];

export function Write({ room, first }: { room: Room; first?: Kind }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const { items } = useData(room.id);
  const have = [...new Set(items.map((i) => i.list))];
  const [text, setText] = useState('');
  // Null means the app's own reading; anything the person picks or types stays theirs.
  const [picked, setPicked] = useState<Kind | null>(first ?? null);
  const [titled, setTitled] = useState<string | null>(null);
  const [named, setNamed] = useState<string | null>(null);
  const [filed, setFiled] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [rating, setRating] = useState(8);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);

  // Tea has its own window now, so this box is for recs and plans.
  const kind: Kind = picked && picked !== 'tea' ? picked : kindOf(text) === 'plan' ? 'plan' : 'rec';
  const look = KINDS.find((k) => k.key === kind)!;
  const plan = readPlan(text, toDateString(new Date()));
  const ideas = kind === 'plan' ? titleIdeas(text) : headlines(text);
  const title = (titled ?? ideas[0] ?? text.trim()).trim();
  const before = known(text, items);
  const thing = named ?? before?.title ?? thingIn(text);
  const list = filed ?? before?.list ?? listOf(text, have);
  const when = { date: date ?? plan.dates[0]?.date ?? tomorrow(), time: time ?? plan.dates[0]?.time ?? '19:00', place: place ?? plan.places[0] ?? '' };
  const ready = kind === 'rec' ? thing.trim().length > 0 && list.trim().length > 0 : title.length > 0;
  const lists = [...new Set([list, ...have])].filter(Boolean);

  function send() {
    const body = text.trim();
    const head = kind === 'rec' ? thing.trim() : title;
    publish(room.id, { kind, title: head, body: body === head ? '' : body, photos, list: list.trim(), rating, ...when, place: when.place.trim() });
    back();
  }
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>{room.name}</Text>
        <Tap label={look.send} off={!ready} onPress={send} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 22, padding: 20, paddingBottom: 40 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <TextInput accessibilityLabel={look.ask} autoFocus maxLength={2000} multiline onChangeText={setText} placeholder={look.ask} placeholderTextColor={colors.quiet} scrollEnabled={false} style={t.input} value={text} />
          <View style={s.kinds}>
            {KINDS.map((k) => (
              <Pressable accessibilityRole="radio" accessibilityState={{ checked: kind === k.key }} key={k.key} onPress={() => setPicked(k.key)} style={[s.pick, kind === k.key && { backgroundColor: colors.card }]}>
                <Icon name={k.icon} size={16} color={kind === k.key ? colors.ink : colors.quiet} /><Text style={[s.pickText, kind === k.key && { color: colors.ink }]}>{k.label}</Text>
              </Pressable>
            ))}
          </View>
          {kind === 'rec' ? (
            <View style={{ gap: 18 }}>
              <View style={{ gap: 6 }}><Text style={t.when}>What is it?</Text><TextInput accessibilityLabel="What is it?" maxLength={80} onChangeText={setNamed} placeholder="Its name" placeholderTextColor={colors.quiet} style={s.field} value={thing} /></View>
              <View style={{ gap: 8 }}>
                <Text style={t.when}>{list || adding ? 'Goes in' : 'Pick a list'}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {lists.map((name) => <Chip icon={sortOf(name).icon} key={name} label={name} on={!adding && name === list} onPress={() => { setAdding(false); setFiled(name); }} />)}
                  <Chip icon="plus" label="New list" on={adding} onPress={() => { setAdding(true); setFiled(''); }} />
                </View>
                {adding ? <TextInput accessibilityLabel="Name the new list" autoFocus maxLength={40} onChangeText={setFiled} placeholder="Name the list" placeholderTextColor={colors.quiet} style={s.field} value={filed ?? ''} /> : null}
              </View>
              <Slide onChange={setRating} theme={room.theme} value={rating} />
            </View>
          ) : text.trim().length > 0 ? (
            <View>
              <Text style={[t.when, { paddingBottom: 4 }]}>Headline</Text>
              <TextInput accessibilityLabel="Headline" maxLength={80} onChangeText={setTitled} placeholder="Write your own" placeholderTextColor={colors.quiet} style={s.field} value={titled ?? ideas[0] ?? ''} />
              {ideas.filter((idea) => idea !== title).map((idea) => <Pressable accessibilityRole="button" key={idea} onPress={() => setTitled(idea)} style={[t.row, t.rule]}><Text style={{ color: colors.quiet, flex: 1, fontSize: 17 }}>{idea}</Text></Pressable>)}
            </View>
          ) : null}
          {kind === 'plan' ? (
            <View style={{ gap: 4 }}>
              <DateRow label="Day" onChange={setDate} value={when.date} />
              <TimeRow label="Time" onChange={setTime} value={when.time} />
              <View style={[t.row, { minHeight: 44, paddingVertical: 0 }]}><Text style={t.name}>Where</Text><TextInput accessibilityLabel="Where" maxLength={80} onChangeText={setPlace} placeholder="Your place, a bar, a park" placeholderTextColor={colors.quiet} style={{ color: colors.ink, flex: 1, fontSize: 17, height: 44, textAlign: 'right' }} value={when.place} /></View>
            </View>
          ) : null}
          {kind === 'plan' ? null : (
            <View style={{ gap: 12 }}>
              {photos.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{photos.map((p) => <Pressable accessibilityLabel="Take this photo out" accessibilityRole="button" key={p} onPress={() => setPhotos(photos.filter((x) => x !== p))}><Pic id={p} style={{ borderRadius: 14, height: 84, width: 84 }} /><View style={s.off}><Icon name="xmark" size={10} color="#ffffff" /></View></Pressable>)}</View> : null}
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void choosePhotos(10).then((all) => setPhotos((now) => [...now, ...all]))} style={{ alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 }}><Icon name="photo" size={20} color={colors.ink} /><Text style={t.said}>Add photos</Text></Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}

/** Something worth repeating, who said it, and the story. */
export function LinePage({ room, text: kept, by: from }: { room: Room; text?: string; by?: string }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [text, setText] = useState(kept ?? '');
  const [by, setBy] = useState<string | null>(from ?? null);
  const [story, setStory] = useState('');
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text style={t.name}>For the lore</Text>
        <Tap label="Keep it" off={!text.trim()} onPress={() => { keepLine(room.id, { text: text.trim(), by, story: story.trim() }); back(); }} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 24, padding: 20 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        <TextInput accessibilityLabel="The line" autoFocus={!kept} maxLength={200} multiline onChangeText={setText} placeholder="What was said, or what happened" placeholderTextColor={colors.quiet} scrollEnabled={false} style={t.input} value={text} />
        <View style={{ gap: 8 }}>
          <Text style={t.when}>Who said it?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[ME, ...PEOPLE].map((n) => <Chip key={n} label={n} on={by === n} onPress={() => setBy(by === n ? null : n)} />)}</View>
        </View>
        <View style={{ gap: 6 }}><Text style={t.when}>The story, if it needs one</Text><TextInput accessibilityLabel="The story" maxLength={200} onChangeText={setStory} placeholder="Arrived 94 minutes later" placeholderTextColor={colors.quiet} style={s.field} value={story} /></View>
      </ScrollView>
    </Page>
  );
}

const s = StyleSheet.create({
  kinds: { backgroundColor: colors.wash, borderRadius: 18, flexDirection: 'row', padding: 4 },
  pick: { alignItems: 'center', borderRadius: 14, flex: 1, flexDirection: 'row', gap: 7, height: 42, justifyContent: 'center' },
  pickText: { color: colors.quiet, fontSize: 16, fontWeight: '600' },
  field: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.3, minHeight: 44, paddingVertical: 6 },
  off: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.65)', borderRadius: 10, height: 20, justifyContent: 'center', position: 'absolute', right: 5, top: 5, width: 20 },
});
