import { schemas, toBubbleError, type EventDetail } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateSheet } from '@/events/DateSheet';
import { AddRow, Divider, formStyles, Section } from '@/events/FormParts';
import { describeSlot, durationToKey, durationToMinutes, type DateSlot, type PlaceSlot } from '@/events/form';
import { PlaceSheet } from '@/events/PlaceSheet';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Backdrop, Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { SwipeRow } from '@/ui/SwipeRow';
import { useAction } from '@/ui/useAction';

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
  const [place, setPlace] = useState<PlaceSlot | null>(
    event.place ? { label: event.place, ...(event.placeLat != null && event.placeLng != null ? { lat: event.placeLat, lng: event.placeLng } : {}) } : null,
  );
  const [placeOpen, setPlaceOpen] = useState(false);
  const confirmed = event.status === 'confirmed';
  const [slot, setSlot] = useState<DateSlot>({ date: event.localDate ?? '', time: event.localTime, duration: durationToKey(event.durationMinutes) });
  const [dateOpen, setDateOpen] = useState(false);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);
  const online = event.locationKind === 'online';

  async function submit() {
    const input = {
      eventId: event.id,
      title,
      note,
      locationKind: event.locationKind,
      place: online ? null : place?.label ?? null,
      placeCoord: !online && place?.lat !== undefined && place.lng !== undefined ? { lat: place.lat, lng: place.lng } : null,
      placeOpen: event.placeOpen && !online && !place,
      link: online ? link : null,
      durationMinutes: confirmed ? durationToMinutes(slot.duration) : event.durationMinutes,
      date: confirmed ? slot.date : null,
      time: confirmed ? slot.time : null,
      version: event.version,
    };
    const parsed = schemas.editEventInput.safeParse(input);
    if (!parsed.success) {
      setFieldProblem(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    setFieldProblem(null);
    const ok = await action.run(async () => {
      await api.editEvent(input);
    });
    if (ok) router.back();
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <Backdrop>
      <SafeAreaView edges={['bottom']} style={styles.flex}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
            <Glass style={styles.card}>
              <Field label="Title" maxLength={120} onChangeText={setTitle} placeholder="Saturday brunch" value={title} />

              {confirmed ? (
                <>
                  <Divider />
                  <Section
                    icon="calendar"
                    title="When"
                    info={event.series ? 'Changing the date moves just this gathering.' : 'Tap to change the date, start time or how long it lasts.'}>
                    <SwipeRow label={`Date: ${describeSlot(slot)}`} onPress={() => setDateOpen(true)}>
                      <Icon name="calendar" size={18} color={colors.ink} />
                      <Text style={formStyles.rowText}>{describeSlot(slot)}</Text>
                      <Icon name="chevron.right" size={12} color={colors.quiet} />
                    </SwipeRow>
                  </Section>
                </>
              ) : null}

              <Divider />
              <Section
                icon="mappin.and.ellipse"
                title="Where"
                info={event.placeOpen ? 'Members are still voting on the place. Leave it empty to keep the vote going, or add one to settle it.' : undefined}>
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
                ) : place ? (
                  <SwipeRow
                    label={`Place: ${place.label}`}
                    onPress={() => setPlaceOpen(true)}
                    onDelete={event.placeOpen ? () => setPlace(null) : undefined}>
                    <Icon name="mappin.and.ellipse" size={18} color={colors.ink} />
                    <Text numberOfLines={2} style={formStyles.rowText}>
                      {place.label}
                    </Text>
                    {place.lat !== undefined ? <Icon name="map" size={14} color={colors.quiet} /> : null}
                    <Icon name="chevron.right" size={12} color={colors.quiet} />
                  </SwipeRow>
                ) : (
                  <AddRow label="Add a place" onPress={() => setPlaceOpen(true)} />
                )}
              </Section>

              <Divider />
              <Field label="Notes (optional)" maxLength={1000} multiline onChangeText={setNote} placeholder="Parking, what to bring…" value={note} />
            </Glass>

            {problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {problem}
              </Text>
            ) : null}
            <Button label="Save changes" busy={action.busy} onPress={submit} />
          </ScrollView>
        </KeyboardAvoidingView>
        <DateSheet
          slot={dateOpen ? slot : null}
          title="Change date"
          taken={[]}
          onSave={(next) => {
            setSlot(next);
            setDateOpen(false);
          }}
          onClose={() => setDateOpen(false)}
        />
        <PlaceSheet
          open={placeOpen}
          initial={place}
          onSave={(next) => {
            setPlace(next);
            setPlaceOpen(false);
          }}
          onClose={() => setPlaceOpen(false)}
        />
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: 28 },
  body: { gap: 16, padding: 20, paddingBottom: 40 },
  card: { gap: 14, padding: 16 },
  error: { color: colors.danger, fontSize: 15 },
});
