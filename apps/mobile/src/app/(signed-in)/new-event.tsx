import { schemas } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { cleanChoices, durationToMinutes } from '@/events/form';
import { DateRow, TimeRow, tomorrow } from '@/events/PickerRows';
import { startTonight } from '@/down/rules';
import { PlaceFields, type PlaceDraft } from '@/events/PlaceFields';
import { addDays, COMMON_ZONES, deviceTimeZone, REPEATS } from '@/events/rules';
import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

const { maxDates, maxChoices } = schemas.EVENT_LIMITS;

export default function NewEvent() {
  // `tonight` comes from people who are down now; `date` from a merge that already has its night.
  const { bubbleId, tonight, date } = useLocalSearchParams<{ bubbleId: string; tonight?: string; date?: string }>();
  const router = useRouter();
  const action = useAction();
  const request = useRequestId();
  const [draft, setDraft] = useState<PlaceDraft>({ title: '', note: '', kind: 'in_person', place: '', link: '', duration: '120' });
  const [dates, setDates] = useState<string[]>(() => [tonight ? startTonight().date : (date ?? tomorrow())]);
  const [time, setTime] = useState(() => (tonight ? startTonight().time : '18:00'));
  const [zone, setZone] = useState(deviceTimeZone);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [repeat, setRepeat] = useState<'none' | schemas.EventRepeat>('none');
  const [count, setCount] = useState('4');
  const [choices, setChoices] = useState<string[]>([]);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);

  // Any change to the form is a different request, so only a retry of the same form reuses its id.
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    request.renew();
  };
  const touch = (change: () => void) => changed(change)(undefined);

  const poll = dates.length > 1;
  const zones = COMMON_ZONES.includes(zone) ? COMMON_ZONES : [zone, ...COMMON_ZONES];

  async function submit() {
    const repeating = !poll && repeat !== 'none';
    const input = {
      bubbleId,
      title: draft.title,
      note: draft.note,
      locationKind: draft.kind,
      place: draft.kind === 'in_person' ? draft.place : null,
      link: draft.kind === 'online' ? draft.link : null,
      durationMinutes: durationToMinutes(draft.duration),
      timeZone: zone,
      time,
      dates,
      repeat: repeating ? repeat : null,
      count: repeating ? Number(count) : null,
      choices: cleanChoices(choices),
      requestId: request.id,
    };
    const parsed = schemas.createEventInput.safeParse(input);
    if (!parsed.success) {
      setFieldProblem(Number.isNaN(input.count) ? 'Choose 2–52 gatherings.' : (parsed.error.issues[0]?.message ?? 'Check the details and try again.'));
      return;
    }
    setFieldProblem(null);
    let eventId: string | null = null;
    const ok = await action.run(async () => {
      eventId = (await api.createEvent(input)).id;
    });
    if (ok && eventId) router.replace({ pathname: '/event/[eventId]', params: { eventId } });
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <PlaceFields
            draft={draft}
            onChange={(key, value) => {
              setDraft((current) => ({ ...current, [key]: value }));
              request.renew();
            }}
          />

          <Section
            title={poll ? 'Dates to vote on' : 'When'}
            hint={poll ? 'Everyone votes for the dates that work. You pick the winner.' : 'Add more dates to let people vote instead.'}>
            {dates.map((date, index) => (
              <DateRow
                key={index}
                label={poll ? `Date option ${index + 1}` : 'Date'}
                value={date}
                onChange={changed((value: string) => setDates((all) => all.map((d, i) => (i === index ? value : d))))}
                onRemove={poll ? () => touch(() => setDates((all) => all.filter((_, i) => i !== index))) : undefined}
              />
            ))}
            {dates.length < maxDates ? (
              <Button
                label="Add another date"
                variant="quiet"
                onPress={() => touch(() => setDates((all) => [...all, addDays(all[all.length - 1]!, 1)]))}
              />
            ) : null}
            <TimeRow label="Start time" value={time} onChange={changed(setTime)} />
            <Button label={`Time zone: ${zone.replace(/_/g, ' ')}`} variant="quiet" onPress={() => setZoneOpen((open) => !open)} />
            {zoneOpen ? (
              <Chips
                label="Time zone"
                options={zones.map((z) => ({ key: z, label: z.replace(/_/g, ' ') }))}
                value={zone}
                onChange={changed(setZone)}
              />
            ) : null}
          </Section>

          {!poll ? (
            <Section title="Repeat">
              <Chips label="Repeat" options={REPEATS} value={repeat} onChange={changed<'none' | schemas.EventRepeat>(setRepeat)} />
              {repeat !== 'none' ? (
                <Field
                  label="How many gatherings in total"
                  keyboardType="number-pad"
                  maxLength={2}
                  onChangeText={changed(setCount)}
                  value={count}
                />
              ) : null}
            </Section>
          ) : null}

          <Section title="Let people vote on something" hint="For example, which restaurant or which game. Optional.">
            {choices.map((choice, index) => (
              <Field
                key={index}
                label={`Option ${index + 1}`}
                maxLength={80}
                placeholder={index === 0 ? 'Thai place' : index === 1 ? 'Pizza place' : 'Another idea'}
                onChangeText={changed((value: string) => setChoices((all) => all.map((c, i) => (i === index ? value : c))))}
                value={choice}
              />
            ))}
            {choices.length < maxChoices ? (
              <View style={styles.optionButtons}>
                <Button
                  label={choices.length === 0 ? 'Add a vote' : 'Add an option'}
                  variant="quiet"
                  onPress={() => touch(() => setChoices((all) => (all.length === 0 ? ['', ''] : [...all, ''])))}
                />
                {choices.length > 0 ? (
                  <Button label="Remove vote" variant="danger" onPress={() => touch(() => setChoices([]))} />
                ) : null}
              </View>
            ) : null}
          </Section>

          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <Button label={poll ? 'Ask for dates' : repeat === 'none' ? 'Create get-together' : 'Create series'} busy={action.busy} onPress={submit} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 20, padding: 20, paddingBottom: 40 },
  optionButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  error: { color: colors.danger, fontSize: 15 },
});
