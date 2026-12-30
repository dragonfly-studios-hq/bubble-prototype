// TRIAL: make a plan. Write what it is and the day, time and place fill in; add other times or places and the group votes.
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateRow, TimeRow } from '@/events/PickerRows';
import { readPlan, titleIdeas } from '@/events/read';
import { addDays, toDateString } from '@/events/rules';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { InfoButton } from '@/ui/InfoButton';
import { Page, Pic, Tap, type Room } from './parts';
import { cleanPlaces, cleanSlots, coverIdeas, lookKey, MAX_PLACES, MAX_SLOTS, REMINDERS, reminderWord, type Slot } from './plan';
import { remindMe } from './remind';
import { Chip, t, useGo } from './shared';
import { choosePhotos, publishPlan } from './store';

export function PlanPage({ room }: { room: Room }) {
  const inset = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { back } = useGo();
  const [text, setText] = useState('');
  const [titled, setTitled] = useState<string | null>(null);
  const [slotsSet, setSlots] = useState<Slot[] | null>(null);
  const [placesSet, setPlaces] = useState<string[] | null>(null);
  const [notes, setNotes] = useState('');
  const [hours, setHours] = useState<number | null>(24);
  const [lookAt, setLookAt] = useState(0);
  const [mine, setMine] = useState<string | null>(null);

  const today = toDateString(new Date());
  const read = readPlan(text, today);
  const ideas = titleIdeas(text);
  const title = (titled ?? ideas[0] ?? text.trim()).trim();
  // What was written fills these in until the person changes them.
  const slots = slotsSet ?? (read.dates.length > 0 ? read.dates.map((d) => ({ date: d.date, time: d.time ?? '19:00' })) : [{ date: addDays(today, 1), time: '19:00' }]);
  const places = placesSet ?? (read.places.length > 0 ? read.places : ['']);
  const looks = coverIdeas(text);
  const cover = mine ?? lookKey(looks[Math.min(lookAt, looks.length - 1)]!);
  const ready = title.length > 0;
  const across = width - 40;

  const editSlot = (i: number, patch: Partial<Slot>) => setSlots(slots.map((s, at) => (at === i ? { ...s, ...patch } : s)));
  const editPlace = (i: number, place: string) => setPlaces(places.map((p, at) => (at === i ? place : p)));
  const pickOwn = () => void choosePhotos(1).then((all) => all[0] && setMine(all[0]));

  function send() {
    if (!ready) return;
    const clean = cleanSlots(slots);
    publishPlan(room.id, { title, notes, cover, slots: clean, places: cleanPlaces(places), remind: hours ?? undefined });
    if (hours && clean[0]) void remindMe(title, clean[0], hours);
    back();
  }
  return (
    <Page theme={room.theme}>
      <View style={[t.head, { justifyContent: 'space-between', paddingTop: inset.top + 4 }]}>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={back}><Text style={t.said}>Cancel</Text></Pressable>
        <Text numberOfLines={1} style={[t.name, { flexShrink: 1 }]}>Make a plan</Text>
        <Tap label="Post" off={!ready} onPress={send} />
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ gap: 24, padding: 20, paddingBottom: 60 }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
          <TextInput accessibilityLabel="What’s the plan?" autoFocus maxLength={2000} multiline onChangeText={setText} placeholder="What’s the plan?" placeholderTextColor={colors.quiet} scrollEnabled={false} style={t.input} value={text} />

          {text.trim().length > 0 ? (
            <View>
              <Text style={[t.when, { paddingBottom: 4 }]}>Title</Text>
              <TextInput accessibilityLabel="Title" maxLength={80} onChangeText={setTitled} placeholder="Write your own" placeholderTextColor={colors.quiet} style={s.field} value={titled ?? ideas[0] ?? ''} />
              {ideas.filter((idea) => idea !== title).map((idea) => <Pressable accessibilityRole="button" key={idea} onPress={() => setTitled(idea)} style={[t.row, t.rule]}><Text style={{ color: colors.quiet, flex: 1, fontSize: 17 }}>{idea}</Text></Pressable>)}
            </View>
          ) : null}

          <View style={{ gap: 10 }}>
            <Text style={t.when}>Cover</Text>
            {mine ? (
              <View>
                <Pic id={mine} style={{ borderRadius: 20, height: 150, width: across }} />
                <Pressable accessibilityLabel="Go back to the ideas" accessibilityRole="button" hitSlop={8} onPress={() => setMine(null)} style={s.off}><Icon name="xmark" size={12} color="#ffffff" /></Pressable>
              </View>
            ) : (
              <>
                <ScrollView accessibilityLabel="Cover ideas" horizontal onMomentumScrollEnd={(e) => setLookAt(Math.round(e.nativeEvent.contentOffset.x / (across + 12)))} showsHorizontalScrollIndicator={false} snapToInterval={across + 12} decelerationRate="fast" contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }} style={{ marginHorizontal: -20 }}>
                  {looks.map((look) => (
                    <LinearGradient colors={look.colors} end={{ x: 1, y: 1 }} key={look.key} start={{ x: 0, y: 0 }} style={[s.look, { width: across }]}>
                      <Icon name={look.icon} size={54} color="#ffffffd9" />
                    </LinearGradient>
                  ))}
                </ScrollView>
                <View style={s.dots}>{looks.map((look, i) => <View key={look.key} style={[s.dot, i === lookAt && s.dotOn]} />)}</View>
              </>
            )}
            <Pressable accessibilityRole="button" hitSlop={8} onPress={pickOwn} style={s.link}><Icon name="photo" size={18} color={colors.ink} /><Text style={t.said}>{mine ? 'Choose a different photo' : 'Use my own photo'}</Text></Pressable>
          </View>

          <View style={{ gap: 6 }}>
            <View style={s.heading}><Text style={t.when}>When</Text><InfoButton title="more than one time" message="Add more than one time and the group gets a poll to settle it." /></View>
            {slots.map((slot, i) => (
              <View key={i} style={s.slot}>
                <DateRow label="Day" onChange={(date) => editSlot(i, { date })} onRemove={slots.length > 1 ? () => setSlots(slots.filter((_, at) => at !== i)) : undefined} value={slot.date} />
                <TimeRow label="Time" onChange={(time) => editSlot(i, { time })} value={slot.time} />
              </View>
            ))}
            {slots.length < MAX_SLOTS ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { const last = slots[slots.length - 1]!; setSlots([...slots, { date: addDays(last.date, 1), time: last.time }]); }} style={s.link}><Icon name="plus" size={18} color={colors.ink} /><Text style={t.said}>Add another time</Text></Pressable> : null}
          </View>

          <View style={{ gap: 6 }}>
            <View style={s.heading}><Text style={t.when}>Where</Text><InfoButton title="more than one place" message="Add more than one place and the group gets a poll to settle it." /></View>
            {places.map((place, i) => (
              <View key={i} style={s.place}>
                <TextInput accessibilityLabel={places.length > 1 ? `Place ${i + 1}` : 'Where'} maxLength={80} onChangeText={(x) => editPlace(i, x)} placeholder="Your place, a bar, a park" placeholderTextColor={colors.quiet} style={s.placeInput} value={place} />
                {places.length > 1 ? <Pressable accessibilityLabel={`Take out place ${i + 1}`} accessibilityRole="button" hitSlop={10} onPress={() => setPlaces(places.filter((_, at) => at !== i))}><Icon name="xmark.circle.fill" size={22} color={colors.quiet} /></Pressable> : null}
              </View>
            ))}
            {places.length < MAX_PLACES ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setPlaces([...places, ''])} style={s.link}><Icon name="plus" size={18} color={colors.ink} /><Text style={t.said}>Add another place</Text></Pressable> : null}
          </View>

          <View style={{ gap: 6 }}>
            <Text style={t.when}>Notes, if any</Text>
            <TextInput accessibilityLabel="Notes" maxLength={500} multiline onChangeText={setNotes} placeholder="Bring cash, parking is round the back" placeholderTextColor={colors.quiet} style={[s.field, { minHeight: 44 }]} value={notes} />
          </View>

          <View style={{ gap: 8 }}>
            <View style={s.heading}><Text style={t.when}>Remind people</Text><InfoButton title="reminders" message="A nudge this long before it starts. For now it only reaches this phone." /></View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Don’t" on={hours === null} onPress={() => setHours(null)} />
              {REMINDERS.map((h) => <Chip key={h} label={reminderWord(h)} on={hours === h} onPress={() => setHours(h)} />)}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}

const s = StyleSheet.create({
  field: { color: colors.ink, fontSize: 17, minHeight: 44, paddingVertical: 8 },
  heading: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  slot: { borderColor: colors.edge, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 4 },
  place: { alignItems: 'center', borderColor: colors.edge, borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 8, minHeight: 48, paddingHorizontal: 14 },
  placeInput: { color: colors.ink, flex: 1, fontSize: 17, minHeight: 46, padding: 0 },
  link: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 40 },
  look: { alignItems: 'center', borderRadius: 20, height: 150, justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { backgroundColor: colors.edge, borderRadius: 3, height: 6, width: 6 },
  dotOn: { backgroundColor: colors.ink },
  off: { alignItems: 'center', backgroundColor: '#000000a0', borderRadius: 14, height: 28, justifyContent: 'center', position: 'absolute', right: 8, top: 8, width: 28 },
});
