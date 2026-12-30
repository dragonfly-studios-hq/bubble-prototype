// Making a plan. The day, time and place fill themselves in from the words, and each can be changed.
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateRow, TimeRow, tomorrow } from '@/events/PickerRows';
import { readPlan, titleIdeas } from '@/events/read';
import { toDateString } from '@/events/rules';
import { colors } from '@/theme';
import { Page, Tap, type Room } from './parts';
import { useSend } from './sending';
import { t, useGo } from './shared';
import { makePlan } from './store';

export function WritePlan({ room, words = '', day }: { room: Room; /** Picked on the calendar, so it beats what the words say. */ day?: string; /** Already written, when a post turned out to be a plan. */ words?: string }) {
  const inset = useSafeAreaInsets();
  const { back } = useGo();
  const [text, setText] = useState(words);
  // Null means the app's own reading; anything the person picks or types stays theirs.
  const [titled, setTitled] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(day ?? null);
  const [time, setTime] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const { busy, send } = useSend(back);
  const plan = readPlan(text, toDateString(new Date()));
  const ideas = titleIdeas(text);
  const title = (titled ?? ideas[0] ?? text.trim()).trim().slice(0, 120);
  const when = { date: date ?? plan.dates[0]?.date ?? tomorrow(), time: time ?? plan.dates[0]?.time ?? '19:00', place: place ?? plan.places[0] ?? '' };
  const post = () => void send(() => makePlan(room.id, { title, body: text.trim() === title ? '' : text.trim(), ...when, place: when.place.trim() }));
  return (
    <Page room={room}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>{room.name}</Text>
        <Tap label={busy ? 'Sending' : 'Post'} off={!title || busy} onPress={post} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 22, padding: 20, paddingBottom: 40 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <TextInput accessibilityLabel="What’s the plan?" autoFocus maxLength={1000} multiline onChangeText={setText} placeholder="What’s the plan?" placeholderTextColor={colors.quiet} scrollEnabled={false} style={t.input} value={text} />
          {text.trim() ? (
            <View>
              <Text style={[t.when, { paddingBottom: 4 }]}>Its name</Text>
              <TextInput accessibilityLabel="Its name" maxLength={80} onChangeText={setTitled} placeholder="Name it" placeholderTextColor={colors.quiet} style={{ color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.3, minHeight: 44, paddingVertical: 6 }} value={titled ?? ideas[0] ?? ''} />
              {ideas.filter((idea) => idea !== title).map((idea) => <Pressable accessibilityRole="button" key={idea} onPress={() => setTitled(idea)} style={[t.row, t.rule]}><Text style={{ color: colors.quiet, flex: 1, fontSize: 17 }}>{idea}</Text></Pressable>)}
            </View>
          ) : null}
          <View style={{ gap: 4 }}>
            <DateRow label="Day" onChange={setDate} value={when.date} />
            <TimeRow label="Time" onChange={setTime} value={when.time} />
            <View style={[t.row, { minHeight: 44, paddingVertical: 0 }]}><Text style={t.name}>Where</Text><TextInput accessibilityLabel="Where" maxLength={80} onChangeText={setPlace} placeholder="Your place, a bar, a park" placeholderTextColor={colors.quiet} style={{ color: colors.ink, flex: 1, fontSize: 17, height: 44, textAlign: 'right' }} value={when.place} /></View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}
