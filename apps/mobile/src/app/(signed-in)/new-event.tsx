import { schemas, type PlanCover } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  cleanChoices,
  DEADLINES,
  DEFAULT_REMINDER,
  ONLINE_PLANS,
  describeFilled,
  describeSlot,
  durationToMinutes,
  REMINDERS,
  reminderToMinutes,
  slotsDeadline,
  sortedSlots,
  titleFromDescription,
  type AutofillField,
  type AutofillValues,
  type DateSlot,
  type DeadlineKey,
  type PlaceSlot,
  type ReminderKey,
} from '@/events/form';
import { startTonight } from '@/down/rules';
import { CoverSheet, CoverTile } from '@/events/CoverSheet';
import { DateSheet } from '@/events/DateSheet';
import { AddRow, Divider, Section } from '@/events/FormParts';
import { tomorrow } from '@/events/PickerRows';
import { titleIdeas } from '@/events/read';
import { PlaceSheet } from '@/events/PlaceSheet';
import { addDays, COMMON_ZONES, deviceTimeZone, formatDeadline } from '@/events/rules';
import { MIN_DESCRIPTION, useAutofill } from '@/events/useAutofill';
import { useCovers } from '@/events/useCovers';
import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { BubbleMenu } from '@/ui/BubbleMenu';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Backdrop, Card } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { SwipeRow } from '@/ui/SwipeRow';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

const { maxDates, maxPlaces, maxChoices } = schemas.EVENT_LIMITS;

// null index: adding a new one; otherwise changing the one at that position.
type DateEdit = { index: number | null; slot: DateSlot };
type PlaceEdit = { index: number | null; place: PlaceSlot | null };

export default function NewPlan() {
  // `tonight` comes from people who are down now; `date` from a merge that already has its night.
  const { bubbleId, tonight, date } = useLocalSearchParams<{ bubbleId: string; tonight?: string; date?: string }>();
  const router = useRouter();
  const action = useAction();
  const request = useRequestId();
  const [description, setDescription] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [kind, setKind] = useState<'in_person' | 'online'>('in_person');
  const [places, setPlaces] = useState<PlaceSlot[]>([]);
  const [placeEdit, setPlaceEdit] = useState<PlaceEdit | null>(null);
  const [link, setLink] = useState('');
  const [slots, setSlots] = useState<DateSlot[]>(() => [{ date: date ?? tomorrow(), time: '18:00', ...(tonight ? startTonight() : null), duration: '120' }]);
  const [dateEdit, setDateEdit] = useState<DateEdit | null>(null);
  const [zone, setZone] = useState(deviceTimeZone);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [deadlineKey, setDeadlineKey] = useState<DeadlineKey>('day-before');
  const [reminder, setReminder] = useState<ReminderKey>(DEFAULT_REMINDER);
  const [choices, setChoices] = useState<string[]>([]);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const [cover, setCover] = useState<PlanCover | null>(null);
  const [coverOpen, setCoverOpen] = useState(false);
  const covers = useCovers(bubbleId);

  // Any change to the form is a different request, so only a retry of the same form reuses its id.
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    request.renew();
  };
  const touch = (change: () => void) => changed(change)(undefined);

  const autofill = useAutofill({
    description,
    zone,
    read: (): AutofillValues => ({ title, slots, kind, places, link, note }),
    apply(patch) {
      if (patch.title !== undefined) setTitle(patch.title);
      if (patch.slots) setSlots(patch.slots);
      if (patch.kind) setKind(patch.kind);
      if (patch.places) setPlaces(patch.places);
      if (patch.link !== undefined) setLink(patch.link);
      if (patch.note !== undefined) {
        setNote(patch.note);
        if (patch.note) setNoteOpen(true);
      }
      request.renew();
    },
  });
  // Something the host changed by hand is theirs: autofill won't overwrite it.
  const edits = <T,>(field: AutofillField, set: (value: T) => void) => (value: T) => {
    autofill.lock(field);
    changed(set)(value);
  };

  const ideas = titleIdeas(description);
  const placePoll = kind === 'in_person' && places.length > 1;
  const datePoll = slots.length > 1;
  const polling = datePoll || placePoll;
  const deadlines = DEADLINES.filter((d) => slotsDeadline(d.key, slots, zone));
  const deadline = deadlines.find((d) => d.key === deadlineKey) ?? deadlines[0];
  const closes = deadline ? slotsDeadline(deadline.key, slots, zone) : null;
  const zones = COMMON_ZONES.includes(zone) ? COMMON_ZONES : [zone, ...COMMON_ZONES];

  // A new date starts out the day after the last one, with the same time and length, skipping any day already taken.
  function nextSlot(): DateSlot {
    const last = slots[slots.length - 1]!;
    let date = addDays(last.date, 1);
    while (slots.some((s) => s.date === date)) date = addDays(date, 1);
    return { ...last, date };
  }

  function saveDate(slot: DateSlot) {
    if (!dateEdit) return;
    autofill.lock('dates');
    touch(() =>
      setSlots((all) => sortedSlots(dateEdit.index === null ? [...all, slot] : all.map((s, i) => (i === dateEdit.index ? slot : s)))),
    );
    setDateEdit(null);
  }

  function savePlace(place: PlaceSlot) {
    if (!placeEdit) return;
    autofill.lock('places');
    touch(() => setPlaces((all) => (placeEdit.index === null ? [...all, place] : all.map((p, i) => (i === placeEdit.index ? place : p)))));
    setPlaceEdit(null);
  }

  function openCovers() {
    setCoverOpen(true);
    const text = `${title} ${description}`.trim();
    if (covers.status === 'idle' && text.length >= MIN_DESCRIPTION) covers.make(title.trim() || titleFromDescription(description), description);
  }

  async function submit() {
    const pins = places.map((p) => (p.lat !== undefined && p.lng !== undefined ? { lat: p.lat, lng: p.lng } : null));
    const inPerson = kind === 'in_person';
    const input = {
      bubbleId,
      title: title.trim() || ideas[0] || titleFromDescription(description),
      description,
      note,
      locationKind: kind,
      place: inPerson && places.length === 1 ? places[0]!.label : null,
      placeCoord: inPerson && places.length === 1 ? pins[0] : null,
      places: placePoll ? places.map((p) => p.label) : [],
      placeCoords: placePoll ? pins : undefined,
      link: kind === 'online' ? link : null,
      durationMinutes: null,
      timeZone: zone,
      time: slots[0]!.time,
      dates: slots.map((s) => s.date),
      times: slots.map((s) => s.time),
      durations: slots.map((s) => durationToMinutes(s.duration)),
      pollCloses: polling && closes ? closes.toISOString() : null,
      reminderMinutes: reminderToMinutes(reminder),
      coverId: cover?.mediaId,
      choices: cleanChoices(choices),
      requestId: request.id,
    };
    if (polling && !closes) {
      setFieldProblem('Pick dates that leave time to vote, or remove some options.');
      return;
    }
    const parsed = schemas.createEventInput.safeParse(input);
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setFieldProblem(null);
    const ok = await action.run(async () => {
      await api.createEvent(input);
    });
    // Back to the chat, where the plan is now a card.
    if (ok) router.dismissTo({ pathname: '/feed/[id]', params: { id: bubbleId, tab: 'chat' } });
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <Backdrop>
      <SafeAreaView edges={['bottom']} style={styles.flex}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
            <Card style={styles.card}>
              <Field
                label="Describe your plan"
                maxLength={2000}
                multiline
                onChangeText={changed(setDescription)}
                placeholder="Brunch at Tartine, Saturday the 7th or 14th around 11. Bring a friend!"
                style={styles.description}
                value={description}
              />
              {autofill.state.kind === 'working' ? (
                <View accessibilityLiveRegion="polite" style={styles.status}>
                  <ActivityIndicator size="small" color={colors.quiet} />
                  <Text style={styles.quiet}>Filling in details…</Text>
                </View>
              ) : null}
              {autofill.state.kind === 'done' ? (
                <View accessibilityLiveRegion="polite" style={styles.status}>
                  <Icon name="sparkles" size={16} color={colors.ink} />
                  <Text style={[styles.quiet, styles.statusText]}>{describeFilled(autofill.state.filled)}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Undo autofill" hitSlop={10} onPress={autofill.undo}>
                    <Text style={styles.undo}>Undo</Text>
                  </Pressable>
                </View>
              ) : null}
              {ideas.length > 0 && (title === '' || ideas.includes(title)) ? (
                <View accessibilityLabel="Title ideas" style={styles.ideas}>
                  {ideas.map((idea) => {
                    const on = idea === title;
                    return (
                      <Pressable
                        key={idea}
                        accessibilityRole="button"
                        accessibilityLabel={`Use the title ${idea}`}
                        accessibilityState={{ selected: on }}
                        onPress={() => {
                          Keyboard.dismiss();
                          edits('title', setTitle)(on ? '' : idea);
                        }}
                        style={({ pressed }) => [styles.idea, on && styles.ideaOn, pressed && styles.dim]}>
                        <Text style={[styles.ideaText, on && styles.ideaTextOn]}>{idea}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
              <Field label="Title" maxLength={120} onChangeText={edits('title', setTitle)} placeholder={ideas[0] ?? 'Optional'} value={title} />

              <Pressable accessibilityRole="button" accessibilityLabel={cover ? 'Change cover' : 'Add a cover'} onPress={openCovers} style={styles.coverRow}>
                {cover ? (
                  <View style={styles.thumb}>
                    <CoverTile cover={cover} label="Chosen cover" />
                  </View>
                ) : (
                  <Icon name="sparkles" size={18} color={colors.ink} />
                )}
                <Text style={styles.rowText}>{cover ? 'Change cover' : 'Add a cover'}</Text>
                <Icon name="chevron.right" size={12} color={colors.quiet} />
              </Pressable>

              <Divider />
              <Section
                icon="calendar"
                title={datePoll ? 'Dates to vote on' : 'When'}
                info="Add more than one date and everyone votes. Swipe a date left to delete it. The poll is pinned in the plan’s replies.">
                {slots.map((slot, index) => (
                  <SwipeRow
                    key={slot.date}
                    label={`Date option ${index + 1}: ${describeSlot(slot)}`}
                    onPress={() => setDateEdit({ index, slot })}
                    onDelete={datePoll ? () => { autofill.lock('dates'); touch(() => setSlots((all) => all.filter((_, i) => i !== index))); } : undefined}>
                    <Icon name="calendar" size={18} color={colors.ink} />
                    <Text style={styles.rowText}>{describeSlot(slot)}</Text>
                    <Icon name="chevron.right" size={12} color={colors.quiet} />
                  </SwipeRow>
                ))}
                {slots.length < maxDates ? <AddRow label="Add another date" onPress={() => setDateEdit({ index: null, slot: nextSlot() })} /> : null}
                <View style={styles.links}>
                  <Button label={zone.replace(/_/g, ' ')} variant="quiet" onPress={() => setZoneOpen((open) => !open)} />
                </View>
                {zoneOpen ? (
                  <Chips label="Time zone" options={zones.map((z) => ({ key: z, label: z.replace(/_/g, ' ') }))} value={zone} onChange={changed(setZone)} />
                ) : null}
              </Section>

              <Divider />
              <Section
                icon="mappin.and.ellipse"
                title={placePoll ? 'Places to vote on' : 'Where'}
                info="Add more than one place and everyone votes. The poll is pinned in the plan’s replies.">
                {ONLINE_PLANS ? (
                  <Chips
                    label="Where"
                    options={[
                      { key: 'in_person', label: 'In person' },
                      { key: 'online', label: 'Online' },
                    ]}
                    value={kind}
                    onChange={edits<'in_person' | 'online'>('where', setKind)}
                  />
                ) : null}
                {kind === 'in_person' ? (
                  <>
                    {places.map((place, index) => (
                      <SwipeRow
                        key={`${place.label}-${index}`}
                        label={`Place option ${index + 1}: ${place.label}`}
                        onPress={() => setPlaceEdit({ index, place })}
                        onDelete={() => { autofill.lock('places'); touch(() => setPlaces((all) => all.filter((_, i) => i !== index))); }}>
                        <Icon name="mappin.and.ellipse" size={18} color={colors.ink} />
                        <Text numberOfLines={2} style={styles.rowText}>
                          {place.label}
                        </Text>
                        {place.lat !== undefined ? <Icon name="map" size={14} color={colors.quiet} /> : null}
                        <Icon name="chevron.right" size={12} color={colors.quiet} />
                      </SwipeRow>
                    ))}
                    {places.length < maxPlaces ? (
                      <AddRow label={places.length === 0 ? 'Add a place' : 'Add another place'} onPress={() => setPlaceEdit({ index: null, place: null })} />
                    ) : null}
                  </>
                ) : (
                  <Field
                    label="Link"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    maxLength={500}
                    onChangeText={edits('link', setLink)}
                    placeholder="https://"
                    value={link}
                  />
                )}
              </Section>

              {polling ? (
                <>
                  <Divider />
                  <Section
                    icon="timer"
                    title="Voting closes"
                    info="Polls lock then and you pick the winner, including if there’s a tie or not everyone voted.">
                    {deadlines.length > 0 ? (
                      <>
                        <Chips
                          label="Voting closes"
                          options={deadlines}
                          value={deadline?.key ?? null}
                          onChange={changed((key: DeadlineKey) => setDeadlineKey(key))}
                        />
                        {closes ? <Text style={styles.quiet}>{`Closes ${formatDeadline(closes.toISOString())}`}</Text> : null}
                      </>
                    ) : (
                      <Text style={styles.quiet}>Your dates are too soon to leave time for voting. Move them later, or remove some options.</Text>
                    )}
                  </Section>
                </>
              ) : null}

              <Divider />
              <View style={styles.menus}>
                <BubbleMenu label="Reminder" caption="Reminder" icon="bell" options={REMINDERS} value={reminder} onChange={changed<ReminderKey>(setReminder)} />
              </View>

              {noteOpen || note ? (
                <Field label="Notes" maxLength={1000} multiline onChangeText={edits('notes', setNote)} placeholder="Parking, what to bring…" value={note} />
              ) : null}
              {choices.length > 0 ? (
                <Section icon="chart.bar" title="Question" info="Ask the group something else, like which game to play. It’s pinned in the replies too.">
                  {choices.map((choice, index) => (
                    <Field
                      key={index}
                      label={`Option ${index + 1}`}
                      maxLength={80}
                      placeholder={index === 0 ? 'Codenames' : index === 1 ? 'Catan' : 'Another idea'}
                      onChangeText={changed((value: string) => setChoices((all) => all.map((c, i) => (i === index ? value : c))))}
                      value={choice}
                    />
                  ))}
                </Section>
              ) : null}
              <View style={styles.links}>
                {!noteOpen && !note ? <Button label="Add notes" variant="quiet" onPress={() => setNoteOpen(true)} /> : null}
                {choices.length === 0 ? (
                  <Button label="Add a question" variant="quiet" onPress={() => touch(() => setChoices(['', '']))} />
                ) : (
                  <>
                    {choices.length < maxChoices ? (
                      <Button label="Add an option" variant="quiet" onPress={() => touch(() => setChoices((all) => [...all, '']))} />
                    ) : null}
                    <Button label="Remove question" variant="danger" onPress={() => touch(() => setChoices([]))} />
                  </>
                )}
              </View>
            </Card>

            {problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {problem}
              </Text>
            ) : null}
            <Button label={polling ? 'Create plan and start polls' : 'Create plan'} busy={action.busy} onPress={submit} />
          </ScrollView>
        </KeyboardAvoidingView>
        <DateSheet
          slot={dateEdit?.slot ?? null}
          title={dateEdit?.index === null ? 'Add a date' : 'Change date'}
          taken={slots.filter((_, i) => i !== dateEdit?.index).map((s) => s.date)}
          onSave={saveDate}
          onClose={() => setDateEdit(null)}
        />
        <PlaceSheet open={placeEdit !== null} initial={placeEdit?.place ?? null} onSave={savePlace} onClose={() => setPlaceEdit(null)} />
        <CoverSheet
          open={coverOpen}
          bubbleId={bubbleId}
          chosen={cover}
          options={covers.options}
          status={covers.status}
          canMake={`${title} ${description}`.trim().length >= MIN_DESCRIPTION}
          onMake={() => covers.make(title.trim() || titleFromDescription(description), description)}
          onSave={(next) => {
            touch(() => setCover(next));
            setCoverOpen(false);
          }}
          onClose={() => setCoverOpen(false)}
        />
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 16, padding: 20, paddingBottom: 40 },
  card: { gap: 14, padding: 16 },
  quiet: { color: colors.quiet, fontSize: 14 },
  description: { minHeight: 88 },
  status: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: -6 },
  statusText: { flex: 1 },
  undo: { color: colors.ink, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  idea: { backgroundColor: colors.wash, borderRadius: 20, justifyContent: 'center', minHeight: 40, paddingHorizontal: 14 },
  ideaOn: { backgroundColor: colors.ink },
  ideaText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  ideaTextOn: { color: colors.canvas },
  dim: { opacity: 0.7 },
  coverRow: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44 },
  thumb: { borderRadius: 10, height: 40, overflow: 'hidden', width: 64 },
  menus: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  rowText: { color: colors.ink, flex: 1, fontSize: 16 },
  error: { color: colors.danger, fontSize: 15 },
});
