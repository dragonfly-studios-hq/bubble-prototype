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
import { InfoButton } from '@/ui/InfoButton';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

const { maxDates, maxPlaces, maxChoices } = schemas.EVENT_LIMITS;

function Section({ icon, title, info, children }: { icon: string; title: string; info?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Icon name={icon} size={18} color={colors.ink} />
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {title}
        </Text>
        {info ? <InfoButton title={title} message={info} /> : null}
      </View>
      {children}
    </View>
  );
}

const Divider = () => <View style={styles.divider} />;

export default function NewPlan() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const action = useAction();
  const request = useRequestId();
  const [description, setDescription] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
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
              <Field label="Title" maxLength={120} onChangeText={changed(setTitle)} placeholder="Optional" value={title} />

              <Divider />
              <Section
                icon="calendar"
                title={datePoll ? 'Dates to vote on' : 'When'}
                info="Add more than one date and everyone votes. The poll is pinned in the plan’s replies.">
                {dates.map((date, index) => (
                  <DateRow
                    key={index}
                    label={datePoll ? `Date option ${index + 1}` : 'Date'}
                    value={date}
                    onChange={changed((value: string) => setDates((all) => all.map((d, i) => (i === index ? value : d))))}
                    onRemove={datePoll ? () => touch(() => setDates((all) => all.filter((_, i) => i !== index))) : undefined}
                  />
                ))}
                <TimeRow label="Start time" value={time} onChange={changed(setTime)} />
                <View style={styles.links}>
                  {dates.length < maxDates ? (
                    <Button
                      label="Add another date"
                      variant="quiet"
                      onPress={() => touch(() => setDates((all) => [...all, addDays(all[all.length - 1]!, 1)]))}
                    />
                  ) : null}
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
                      <View style={styles.links}>
                        <Button label="Add another place" variant="quiet" onPress={() => touch(() => setPlaces((all) => [...all, '']))} />
                      </View>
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
                <BubbleMenu label="How long" icon="clock" options={durationOptions()} value={duration} onChange={changed<DurationKey>(setDuration)} />
                <BubbleMenu label="Reminder" icon="bell" options={REMINDERS} value={reminder} onChange={changed<ReminderKey>(setReminder)} />
              </View>

              {noteOpen || note ? (
                <Field label="Notes" maxLength={1000} multiline onChangeText={changed(setNote)} placeholder="Parking, what to bring…" value={note} />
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
            </Glass>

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
  card: { gap: 14, padding: 16 },
  section: { gap: 10 },
  sectionHead: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  divider: { backgroundColor: colors.edge, height: StyleSheet.hairlineWidth },
  quiet: { color: colors.quiet, fontSize: 14 },
  description: { minHeight: 88 },
  menus: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  optionRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 8 },
  remove: { alignItems: 'center', height: 52, justifyContent: 'center', width: 32 },
  removeMark: { color: colors.quiet, fontSize: 18 },
  error: { color: colors.danger, fontSize: 15 },
});
