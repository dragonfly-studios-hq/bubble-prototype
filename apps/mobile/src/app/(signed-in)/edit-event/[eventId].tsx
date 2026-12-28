import { schemas, toBubbleError, type EventDetail } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateSheet } from '@/events/DateSheet';
import { defaultResend, editPlanInput, initialDates, initialPlaces, newKey, selectedKey, sortDates, type DateRow, type PlaceRow } from '@/events/editPlan';
import { describeSlot, DEADLINES, slotsDeadline, type DateSlot, type DeadlineKey, type PlaceSlot } from '@/events/form';
import { AddRow, Divider, formStyles, Section } from '@/events/FormParts';
import { PlaceSheet } from '@/events/PlaceSheet';
import { addDays, formatDeadline } from '@/events/rules';
import { SelectRow } from '@/events/SelectRow';
import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Backdrop, Card } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';

const { maxDates, maxPlaces } = schemas.EVENT_LIMITS;

// null index: adding a new one; otherwise changing the one at that position.
type DateEdit = { index: number | null; slot: DateSlot };
type PlaceEdit = { index: number | null; place: PlaceSlot | null };

const votesLost = (votes: number) => (votes === 1 ? '1 vote for it will be lost.' : `${votes} votes for it will be lost.`);

export default function EditEvent() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api
      .getEvent(eventId)
      .then((found) => live && setEvent(found))
      .catch((error) => live && setProblem(toBubbleError(error).message));
    return () => {
      live = false;
    };
  }, [eventId]);

  if (!event) {
    return (
      <Backdrop>
        <SafeAreaView edges={['bottom']} style={styles.flex}>
          <View style={styles.center}>{problem ? <Text style={styles.error}>{problem}</Text> : <ActivityIndicator color={colors.brand} />}</View>
        </SafeAreaView>
      </Backdrop>
    );
  }
  return <Form event={event} />;
}

function Form({ event }: { event: EventDetail }) {
  const router = useRouter();
  const action = useAction();
  const [title, setTitle] = useState(event.title);
  const [note, setNote] = useState(event.note);
  const [link, setLink] = useState(event.link ?? '');
  const [initial] = useState(() => ({ dates: initialDates(event), places: initialPlaces(event) }));
  const [dates, setDates] = useState<DateRow[]>(initial.dates.rows);
  const [dateChosen, setDateChosen] = useState<string | null>(initial.dates.selected);
  const [places, setPlaces] = useState<PlaceRow[]>(initial.places.rows);
  const [placeChosen, setPlaceChosen] = useState<string | null>(initial.places.selected);
  const [dateEdit, setDateEdit] = useState<DateEdit | null>(null);
  const [placeEdit, setPlaceEdit] = useState<PlaceEdit | null>(null);
  // null: whatever suits the changes (see defaultResend); true or false once the host chooses.
  const [resendDatesChoice, setResendDatesChoice] = useState<boolean | null>(null);
  const [resendPlacesChoice, setResendPlacesChoice] = useState<boolean | null>(null);
  const [deadlineKey, setDeadlineKey] = useState<DeadlineKey>('day-before');
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const online = event.locationKind === 'online';
  // A repeating plan's gathering keeps one date and one place.
  const single = event.series !== null;

  const dateSelected = selectedKey(dates, dateChosen);
  const placeSelected = selectedKey(places, placeChosen);
  const resendDates = dates.length > 1 && (resendDatesChoice ?? defaultResend(dates, event.polls.find((p) => p.kind === 'date')));
  const resendPlaces = places.length > 1 && (resendPlacesChoice ?? defaultResend(places, event.polls.find((p) => p.kind === 'place')));
  const resend = resendDates || resendPlaces;
  const slots = dates.map((r) => r.slot);
  const deadlines = DEADLINES.filter((d) => slotsDeadline(d.key, slots, event.timeZone));
  const deadline = deadlines.find((d) => d.key === deadlineKey) ?? deadlines[0];
  const closes = deadline ? slotsDeadline(deadline.key, slots, event.timeZone) : null;

  // A new date starts out the day after the last one, with the same time and length, skipping any day already taken.
  function nextSlot(): DateSlot {
    const last = dates[dates.length - 1]?.slot ?? { date: addDays(new Date().toISOString().slice(0, 10), 1), time: '18:00', duration: 'none' as const };
    let date = addDays(last.date, 1);
    while (dates.some((r) => r.slot.date === date)) date = addDays(date, 1);
    return { ...last, date };
  }

  function saveDate(slot: DateSlot) {
    if (!dateEdit) return;
    setDates((all) =>
      sortDates(
        dateEdit.index === null
          ? [...all, { key: newKey(), id: null, votes: 0, slot }]
          : all.map((r, i) => (i === dateEdit.index ? { ...r, slot } : r)),
      ),
    );
    setDateEdit(null);
  }

  function savePlace(place: PlaceSlot) {
    if (!placeEdit) return;
    setPlaces((all) =>
      placeEdit.index === null ? [...all, { key: newKey(), id: null, votes: 0, place }] : all.map((r, i) => (i === placeEdit.index ? { ...r, place } : r)),
    );
    setPlaceEdit(null);
  }

  function remove(what: 'date' | 'place', votes: number, run: () => void) {
    if (votes === 0) return run();
    Alert.alert(`Delete this ${what}?`, votesLost(votes), [{ text: 'Not now', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: run }]);
  }

  async function submit() {
    if (resend && !closes) {
      setFieldProblem('Pick dates that leave time to vote, or remove some options.');
      return;
    }
    const input = editPlanInput({
      event,
      title,
      note,
      link,
      dates,
      dateSelected,
      places,
      placeSelected,
      resendDates,
      resendPlaces,
      pollCloses: closes ? closes.toISOString() : null,
    });
    const parsed = schemas.editPlanInput.safeParse(input);
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setFieldProblem(null);
    const ok = await action.run(async () => {
      await api.editPlan(input);
    });
    if (ok) router.back();
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <Backdrop>
      <SafeAreaView edges={['bottom']} style={styles.flex}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
            <Card style={styles.card}>
              <Field label="Title" maxLength={120} onChangeText={setTitle} placeholder="Saturday brunch" value={title} />

              <Divider />
              <Section
                icon="calendar"
                title="When"
                info={
                  single
                    ? 'Changing the date moves just this gathering.'
                    : 'Tap the circle to pick the date. Tap a row to change it. Swipe left to delete one. Sending the poll again keeps the votes.'
                }>
                {dates.map((row, index) => (
                  <SelectRow
                    key={row.key}
                    label={`Date option ${index + 1}: ${describeSlot(row.slot)}`}
                    selected={dateSelected === row.key}
                    canSelect={dates.length > 1}
                    votes={row.votes}
                    onSelect={() => setDateChosen(dateSelected === row.key ? null : row.key)}
                    onPress={() => setDateEdit({ index, slot: row.slot })}
                    onDelete={
                      dates.length > 1 && !single ? () => remove('date', row.votes, () => setDates((all) => all.filter((r) => r.key !== row.key))) : undefined
                    }>
                    <Text style={formStyles.rowText}>{describeSlot(row.slot)}</Text>
                    <Icon name="chevron.right" size={12} color={colors.quiet} />
                  </SelectRow>
                ))}
                {!single && dates.length < maxDates ? (
                  <AddRow label="Add another date" onPress={() => setDateEdit({ index: null, slot: nextSlot() })} />
                ) : null}
                {dates.length > 1 ? (
                  <Chips
                    label="Date poll"
                    options={[
                      { key: 'keep', label: 'Keep voting as is' },
                      { key: 'resend', label: 'Send poll again' },
                    ]}
                    value={resendDates ? 'resend' : 'keep'}
                    onChange={(key) => setResendDatesChoice(key === 'resend')}
                  />
                ) : null}
              </Section>

              <Divider />
              <Section
                icon="mappin.and.ellipse"
                title="Where"
                info={single ? undefined : 'Tap the circle to pick the place. Tap a row to change it. Swipe left to delete one.'}>
                {online ? (
                  <Field
                    label="Link"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    maxLength={500}
                    onChangeText={setLink}
                    placeholder="https://"
                    value={link}
                  />
                ) : (
                  <>
                    {places.map((row, index) => (
                      <SelectRow
                        key={row.key}
                        label={`Place option ${index + 1}: ${row.place.label}`}
                        selected={placeSelected === row.key}
                        canSelect={places.length > 1}
                        votes={row.votes}
                        onSelect={() => setPlaceChosen(placeSelected === row.key ? null : row.key)}
                        onPress={() => setPlaceEdit({ index, place: row.place })}
                        onDelete={
                          places.length > 1 && !single ? () => remove('place', row.votes, () => setPlaces((all) => all.filter((r) => r.key !== row.key))) : undefined
                        }>
                        <Text numberOfLines={2} style={formStyles.rowText}>
                          {row.place.label}
                        </Text>
                        {row.place.lat !== undefined ? <Icon name="map" size={14} color={colors.quiet} /> : null}
                        <Icon name="chevron.right" size={12} color={colors.quiet} />
                      </SelectRow>
                    ))}
                    {!single && places.length < maxPlaces ? (
                      <AddRow label={places.length === 0 ? 'Add a place' : 'Add another place'} onPress={() => setPlaceEdit({ index: null, place: null })} />
                    ) : null}
                    {places.length > 1 ? (
                      <Chips
                        label="Place poll"
                        options={[
                          { key: 'keep', label: 'Keep voting as is' },
                          { key: 'resend', label: 'Send poll again' },
                        ]}
                        value={resendPlaces ? 'resend' : 'keep'}
                        onChange={(key) => setResendPlacesChoice(key === 'resend')}
                      />
                    ) : null}
                  </>
                )}
              </Section>

              {resend ? (
                <>
                  <Divider />
                  <Section icon="timer" title="Voting closes" info="Everyone is told that voting is open again, and it is added to the plan’s replies.">
                    {deadlines.length > 0 ? (
                      <>
                        <Chips label="Voting closes" options={deadlines} value={deadline?.key ?? null} onChange={(key) => setDeadlineKey(key as DeadlineKey)} />
                        {closes ? <Text style={styles.quiet}>{`Closes ${formatDeadline(closes.toISOString())}`}</Text> : null}
                      </>
                    ) : (
                      <Text style={styles.quiet}>Your dates are too soon to leave time for voting. Move them later, or remove some options.</Text>
                    )}
                  </Section>
                </>
              ) : null}

              <Divider />
              <Field label="Notes (optional)" maxLength={1000} multiline onChangeText={setNote} placeholder="Parking, what to bring…" value={note} />
            </Card>

            {problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {problem}
              </Text>
            ) : null}
            <Button label={resend ? 'Save and send poll' : 'Save changes'} busy={action.busy} onPress={submit} />
          </ScrollView>
        </KeyboardAvoidingView>
        <DateSheet
          slot={dateEdit?.slot ?? null}
          title={dateEdit?.index === null ? 'Add a date' : 'Change date'}
          taken={dates.filter((_, i) => i !== dateEdit?.index).map((r) => r.slot.date)}
          onSave={saveDate}
          onClose={() => setDateEdit(null)}
        />
        <PlaceSheet open={placeEdit !== null} initial={placeEdit?.place ?? null} onSave={savePlace} onClose={() => setPlaceEdit(null)} />
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: 28 },
  body: { gap: 16, padding: 20, paddingBottom: 40 },
  card: { gap: 14, padding: 16 },
  quiet: { color: colors.quiet, fontSize: 14 },
  error: { color: colors.danger, fontSize: 15 },
});
