import { schemas, toBubbleError, type EventDetail } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { durationToKey, durationToMinutes } from '@/events/form';
import { DateRow, TimeRow } from '@/events/PickerRows';
import { PlaceFields, type PlaceDraft } from '@/events/PlaceFields';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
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
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        <View style={styles.center}>{problem ? <Text style={styles.error}>{problem}</Text> : <ActivityIndicator color={colors.brand} />}</View>
      </SafeAreaView>
    );
  }
  return <Form event={event} />;
}

function Form({ event }: { event: EventDetail }) {
  const router = useRouter();
  const action = useAction();
  const [draft, setDraft] = useState<PlaceDraft>({
    title: event.title,
    note: event.note,
    kind: event.locationKind,
    place: event.place ?? '',
    link: event.link ?? '',
    duration: durationToKey(event.durationMinutes),
  });
  const confirmed = event.status === 'confirmed';
  const [date, setDate] = useState(event.localDate ?? '');
  const [time, setTime] = useState(event.localTime);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);

  async function submit() {
    const input = {
      eventId: event.id,
      title: draft.title,
      note: draft.note,
      locationKind: draft.kind,
      place: draft.kind === 'in_person' ? draft.place : null,
      placeOpen: event.placeOpen && draft.kind === 'in_person' && !draft.place.trim(),
      link: draft.kind === 'online' ? draft.link : null,
      durationMinutes: durationToMinutes(draft.duration),
      date: confirmed ? date : null,
      time: confirmed ? time : null,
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
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <PlaceFields
            draft={draft}
            currentDuration={event.durationMinutes}
            onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))}
          />
          {confirmed ? (
            <Section title="When" hint={event.series ? 'Changing the date moves just this gathering.' : undefined}>
              <DateRow label="Date" value={date} onChange={setDate} />
              <TimeRow label="Start time" value={time} onChange={setTime} />
            </Section>
          ) : null}
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <Button label="Save changes" busy={action.busy} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: 28 },
  body: { gap: 20, padding: 20, paddingBottom: 40 },
  error: { color: '#b3261e', fontSize: 15 },
});
