import { schemas } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  cleanChoices,
  DEADLINES,
  DEFAULT_REMINDER,
  durationOptions,
  durationToMinutes,
  pollDeadline,
  REMINDERS,
  reminderToMinutes,
  titleFromDescription,
  type DeadlineKey,
  type DurationKey,
  type ReminderKey,
} from '@/events/form';
import { DateRow, TimeRow, tomorrow } from '@/events/PickerRows';
import { addDays, COMMON_ZONES, deviceTimeZone, formatDeadline } from '@/events/rules';
import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { BubbleMenu } from '@/ui/BubbleMenu';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Backdrop, Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

const { maxDates, maxPlaces, maxChoices } = schemas.EVENT_LIMITS;

function Card({ icon, title, hint, children }: { icon: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <Glass style={styles.card}>
      <View style={styles.cardHead}>
        <Icon name={icon} size={18} color={colors.ink} />
        <Text accessibilityRole="header" style={styles.cardTitle}>
          {title}
        </Text>
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </Glass>
  );
}

export default function NewPlan() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const action = useAction();
  const request = useRequestId();
  const [description, setDescription] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState<'in_person' | 'online'>('in_person');
  const [places, setPlaces] = useState<string[]>(['']);
  const [link, setLink] = useState('');
  const [duration, setDuration] = useState<DurationKey>('120');
  const [dates, setDates] = useState<string[]>(() => [tomorrow()]);
  const [time, setTime] = useState('18:00');
  const [zone, setZone] = useState(deviceTimeZone);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [deadlineKey, setDeadlineKey] = useState<DeadlineKey>('day-before');
  const [reminder, setReminder] = useState<ReminderKey>(DEFAULT_REMINDER);
  const [choices, setChoices] = useState<string[]>([]);
  const [fieldProblem, setFieldProblem] = useState<string | null>(null);

  // Any change to the form is a different request, so only a retry of the same form reuses its id.
  const changed = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    request.renew();
  };
  const touch = (change: () => void) => changed(change)(undefined);

  const typedPlaces = places.map((p) => p.trim()).filter(Boolean);
  const placePoll = kind === 'in_person' && typedPlaces.length > 1;
  const datePoll = dates.length > 1;
  const polling = datePoll || placePoll;
  const deadlines = DEADLINES.filter((d) => pollDeadline(d.key, dates, time, zone));
  const deadline = deadlines.find((d) => d.key === deadlineKey) ?? deadlines[0];
  const closes = deadline ? pollDeadline(deadline.key, dates, time, zone) : null;
  const zones = COMMON_ZONES.includes(zone) ? COMMON_ZONES : [zone, ...COMMON_ZONES];

  async function submit() {
    const input = {
      bubbleId,
      title: title.trim() || titleFromDescription(description),
      description,
      note,
      locationKind: kind,
      place: kind === 'in_person' && typedPlaces.length === 1 ? typedPlaces[0] : null,
      places: placePoll ? typedPlaces : [],
      link: kind === 'online' ? link : null,
      durationMinutes: durationToMinutes(duration),
      timeZone: zone,
      time,
      dates,
      pollCloses: polling && closes ? closes.toISOString() : null,
      reminderMinutes: reminderToMinutes(reminder),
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
    let eventId: string | null = null;
    const ok = await action.run(async () => {
      eventId = (await api.createEvent(input)).id;
    });
    if (ok && eventId) router.replace({ pathname: '/event/[eventId]', params: { eventId } });
  }

  const problem = fieldProblem ?? action.problem;
  return (
    <Backdrop>
      <SafeAreaView edges={['bottom']} style={styles.flex}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
            <Text accessibilityRole="header" style={styles.heading}>
              What’s the plan?
            </Text>
            <Glass style={styles.card}>
              <Field
                label="Describe your plan"
                maxLength={2000}
                multiline
                onChangeText={changed(setDescription)}
                placeholder="Brunch at Tartine, Saturday the 7th or 14th around 11. Bring a friend!"
                style={styles.description}
                value={description}
              />
              <Text style={styles.hint}>Write it the way you’d say it. Then fill in the details below.</Text>
            </Glass>

            <Card icon="textformat" title="Plan name" hint="Leave it blank and we’ll use the start of your description.">
              <Field label="Title" maxLength={120} onChangeText={changed(setTitle)} placeholder="Saturday brunch" value={title} />
            </Card>

            <Card
              icon="calendar"
              title={datePoll ? 'Dates to vote on' : 'When'}
              hint={datePoll ? 'Everyone votes for the dates that work. It’s pinned in the plan’s replies.' : 'Add more dates to let people vote instead.'}>
              {dates.map((date, index) => (
                <DateRow
                  key={index}
                  label={datePoll ? `Date option ${index + 1}` : 'Date'}
                  value={date}
                  onChange={changed((value: string) => setDates((all) => all.map((d, i) => (i === index ? value : d))))}
                  onRemove={datePoll ? () => touch(() => setDates((all) => all.filter((_, i) => i !== index))) : undefined}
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
                <Chips label="Time zone" options={zones.map((z) => ({ key: z, label: z.replace(/_/g, ' ') }))} value={zone} onChange={changed(setZone)} />
              ) : null}
            </Card>

            <Card
              icon="mappin.and.ellipse"
              title={placePoll ? 'Places to vote on' : 'Where'}
              hint={kind === 'in_person' ? (placePoll ? 'Everyone votes for the places that work.' : 'Add more places to let people vote instead.') : undefined}>
              <Chips
                label="Where"
                options={[
                  { key: 'in_person', label: 'In person' },
                  { key: 'online', label: 'Online' },
                ]}
                value={kind}
                onChange={changed<'in_person' | 'online'>(setKind)}
              />
              {kind === 'in_person' ? (
                <>
                  {places.map((place, index) => (
                    <View key={index} style={styles.optionRow}>
                      <View style={styles.flex}>
                        <Field
                          label={places.length > 1 ? `Place option ${index + 1}` : 'Place'}
                          maxLength={200}
                          onChangeText={changed((value: string) => setPlaces((all) => all.map((p, i) => (i === index ? value : p))))}
                          placeholder="Café name or address"
                          value={place}
                        />
                      </View>
                      {places.length > 1 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove place option ${index + 1}`}
                          hitSlop={8}
                          onPress={() => touch(() => setPlaces((all) => all.filter((_, i) => i !== index)))}
                          style={styles.remove}>
                          <Text style={styles.removeMark}>✕</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                  {places.length < maxPlaces ? (
                    <Button label="Add another place" variant="quiet" onPress={() => touch(() => setPlaces((all) => [...all, '']))} />
                  ) : null}
                </>
              ) : (
                <Field
                  label="Link"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  maxLength={500}
                  onChangeText={changed(setLink)}
                  placeholder="https://"
                  value={link}
                />
              )}
              <Chips label="How long" options={durationOptions()} value={duration} onChange={changed(setDuration)} />
            </Card>

            {polling ? (
              <Card icon="timer" title="Voting closes" hint="After this the polls lock, and you decide, including if there’s a tie.">
                {deadlines.length > 0 ? (
                  <>
                    <Chips
                      label="Voting closes"
                      options={deadlines}
                      value={deadline?.key ?? null}
                      onChange={changed((key: DeadlineKey) => setDeadlineKey(key))}
                    />
                    {closes ? <Text style={styles.hint}>{`Closes ${formatDeadline(closes.toISOString())}.`}</Text> : null}
                  </>
                ) : (
                  <Text style={styles.hint}>Your dates are too soon to leave time for voting. Move them later, or remove some options.</Text>
                )}
              </Card>
            ) : null}

            <Card icon="bell" title="Reminder" hint="Everyone who’s going gets a nudge.">
              <BubbleMenu label="Reminder" icon="bell" options={REMINDERS} value={reminder} onChange={changed<ReminderKey>(setReminder)} />
            </Card>

            <Card icon="note.text" title="Notes (optional)">
              <Field label="Notes" maxLength={1000} multiline onChangeText={changed(setNote)} placeholder="Anything to know? Parking, what to bring…" value={note} />
            </Card>

            <Card icon="chart.bar" title="Ask something else (optional)" hint="For example, which game to play.">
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
              <View style={styles.optionButtons}>
                {choices.length < maxChoices ? (
                  <Button
                    label={choices.length === 0 ? 'Add a question' : 'Add an option'}
                    variant="quiet"
                    onPress={() => touch(() => setChoices((all) => (all.length === 0 ? ['', ''] : [...all, ''])))}
                  />
                ) : null}
                {choices.length > 0 ? <Button label="Remove question" variant="danger" onPress={() => touch(() => setChoices([]))} /> : null}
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
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 16, padding: 20, paddingBottom: 40 },
  heading: { color: colors.ink, fontSize: 30, fontWeight: '800' },
  card: { gap: 12, padding: 16 },
  cardHead: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  hint: { color: colors.quiet, fontSize: 14, lineHeight: 20 },
  description: { minHeight: 120 },
  optionRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  remove: { alignItems: 'center', height: 52, justifyContent: 'center', width: 32 },
  removeMark: { color: colors.quiet, fontSize: 18 },
  optionButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  error: { color: colors.danger, fontSize: 15 },
});
