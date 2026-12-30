// TRIAL: recommend something, and keep a line for the lore.
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { Page, Pic, Slide, Tap, type Room } from './parts';
import { known, listOf, sortOf, thingIn } from './read';
import { Chip, t, useGo } from './shared';
import { choosePhotos, keepLine, ME, PEOPLE, publish, useData } from './store';

/** Recommend something. Plans and tea have their own windows. */
export function Write({ room }: { room: Room }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const { items } = useData(room.id);
  const have = [...new Set(items.map((i) => i.list))];
  const [text, setText] = useState('');
  // Null means the app's own reading; anything the person types stays theirs.
  const [named, setNamed] = useState<string | null>(null);
  const [filed, setFiled] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [rating, setRating] = useState(8);
  const [photos, setPhotos] = useState<string[]>([]);

  const before = known(text, items);
  const thing = named ?? before?.title ?? thingIn(text);
  const list = filed ?? before?.list ?? listOf(text, have);
  const ready = thing.trim().length > 0 && list.trim().length > 0;
  const lists = [...new Set([list, ...have])].filter(Boolean);

  function send() {
    const body = text.trim();
    const head = thing.trim();
    publish(room.id, { kind: 'rec', title: head, body: body === head ? '' : body, photos, list: list.trim(), rating, date: '', time: '', place: '' });
    back();
  }
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>{room.name}</Text>
        <Tap label="Post" off={!ready} onPress={send} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 22, padding: 20, paddingBottom: 40 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <TextInput accessibilityLabel="What should everyone try?" autoFocus maxLength={2000} multiline onChangeText={setText} placeholder="What should everyone try?" placeholderTextColor={colors.quiet} scrollEnabled={false} style={t.input} value={text} />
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
          <View style={{ gap: 12 }}>
            {photos.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{photos.map((p) => <Pressable accessibilityLabel="Take this photo out" accessibilityRole="button" key={p} onPress={() => setPhotos(photos.filter((x) => x !== p))}><Pic id={p} style={{ borderRadius: 14, height: 84, width: 84 }} /><View style={s.off}><Icon name="xmark" size={10} color="#ffffff" /></View></Pressable>)}</View> : null}
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void choosePhotos(10).then((all) => setPhotos((now) => [...now, ...all]))} style={{ alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 }}><Icon name="photo" size={20} color={colors.ink} /><Text style={t.said}>Add photos</Text></Pressable>
          </View>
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
  field: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.3, minHeight: 44, paddingVertical: 6 },
  off: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.65)', borderRadius: 10, height: 20, justifyContent: 'center', position: 'absolute', right: 5, top: 5, width: 20 },
});
