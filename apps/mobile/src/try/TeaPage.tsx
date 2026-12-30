// TRIAL: spill tea in its own window: a title, some words, photos, and a recommendation if you want to give one. Either the title or the words are enough.
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { ACTIVITIES, activityOf, titleFor } from './activity';
import { Page, Pic, Tap, type Room } from './parts';
import { teaFields } from './read';
import { Chip, t, useGo } from './shared';
import { StarSlider } from './Stars';
import { choosePhotos, publish } from './store';

export function TeaPage({ room }: { room: Room }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [stars, setStars] = useState<number | null>(null);
  const [did, setDid] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  // The title follows the activity until the person types their own, and then it stays theirs.
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed || titleFor(did, subject);
  const fields = teaFields(shown, text);

  function send() {
    if (!fields) return;
    const activity = did ?? activityOf(fields.title, fields.body)?.key;
    publish(room.id, { kind: 'tea', ...fields, photos, list: '', rating: 0, stars: stars ?? undefined, activity, date: '', time: '', place: '' });
    back();
  }
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>Spill the tea</Text>
        <Tap label="Spill it" off={!fields} onPress={send} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 22, padding: 20, paddingBottom: 40 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <View style={{ gap: 10 }}>
            <Text style={t.when}>What were you up to?</Text>
            <ScrollView contentContainerStyle={{ gap: 8 }} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
              {ACTIVITIES.map((a) => <Chip icon={a.icon} key={a.key} label={a.label} on={did === a.key} onPress={() => setDid(did === a.key ? null : a.key)} />)}
            </ScrollView>
            {did ? <TextInput accessibilityLabel="What was it?" autoFocus maxLength={60} onChangeText={setSubject} placeholder="What was it?" placeholderTextColor={colors.quiet} style={s.field} value={subject} /> : null}
          </View>
          <TextInput accessibilityLabel="Title" autoFocus={!did} maxLength={80} onChangeText={setTyped} placeholder="Title" placeholderTextColor={colors.quiet} style={s.title} value={shown} />
          <TextInput accessibilityLabel="What’s the tea?" maxLength={2000} multiline onChangeText={setText} placeholder="What’s the tea?" placeholderTextColor={colors.quiet} scrollEnabled={false} style={t.input} value={text} />
          {fields ? null : <Text style={t.when}>Add a title or some words.</Text>}
          {photos.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {photos.map((p) => (
                <Pressable accessibilityLabel="Take this photo out" accessibilityRole="button" key={p} onPress={() => setPhotos(photos.filter((x) => x !== p))}>
                  <Pic id={p} style={{ borderRadius: 14, height: 84, width: 84 }} /><View style={s.off}><Icon name="xmark" size={10} color="#ffffff" /></View>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => void choosePhotos(10).then((all) => setPhotos((now) => [...now, ...all]))} style={s.row}>
            <Icon name="photo" size={20} color={colors.ink} /><Text style={t.said}>Add photos</Text>
          </Pressable>
          {stars === null ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setStars(4)} style={s.row}>
              <Icon name="star" size={20} color={colors.ink} /><Text style={t.said}>Recommend it</Text>
            </Pressable>
          ) : (
            <View style={{ gap: 6 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={t.when}>Your recommendation</Text>
                <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setStars(null)}><Text style={t.when}>Remove</Text></Pressable>
              </View>
              <StarSlider onChange={setStars} value={stars} />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}

const s = StyleSheet.create({
  title: { color: colors.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.8, minHeight: 44, padding: 0 },
  field: { color: colors.ink, fontSize: 19, minHeight: 40, padding: 0 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 },
  off: { alignItems: 'center', backgroundColor: 'rgba(14,11,17,0.65)', borderRadius: 10, height: 20, justifyContent: 'center', position: 'absolute', right: 5, top: 5, width: 20 },
});
