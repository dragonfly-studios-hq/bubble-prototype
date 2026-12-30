import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { deviceTimeZone } from '@/events/rules';
import { addDays, localDay, shortDay, WEEK_CHOICES } from '@/games/rules';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { InfoButton } from '@/ui/InfoButton';
import { Segments } from '@/ui/Segments';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

type Kind = 'checkin' | 'question';
type Start = 'today' | 'tomorrow' | 'week';
const QUESTION = 'Question of the day';
const STARTS: Record<Start, number> = { today: 0, tomorrow: 1, week: 7 };

/** Hosts and co-hosts start a game here. Everyone in the bubble plays automatically. */
export default function NewGame() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const action = useAction();
  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  const [kind, setKind] = useState<Kind>('checkin');
  const [title, setTitle] = useState('');
  const [activity, setActivity] = useState('');
  const [unit, setUnit] = useState('');
  const [weeks, setWeeks] = useState<'1' | '2' | '4'>('2');
  const [start, setStart] = useState<Start>('today');
  const request = useRequestId(JSON.stringify([kind, title, activity, unit, weeks, start]));
  if (!bubble || bubble.role !== 'admin') return <Redirect href="/" />;

  const today = localDay();
  const startsOn = addDays(today, STARTS[start]);
  const complete = kind === 'question' || (title.trim() !== '' && activity.trim() !== '');
  const make = () =>
    void action.run(async () => {
      const game = await api.createGame({
        bubbleId,
        kind,
        title: title.trim() || QUESTION,
        activity: kind === 'checkin' ? activity : null,
        unit: kind === 'checkin' && unit.trim() ? unit : null,
        startsOn,
        weeks: Number(weeks) as 1 | 2 | 4,
        today,
        timeZone: deviceTimeZone(),
        requestId: request.id,
      });
      router.replace({ pathname: '/game/[id]', params: { id: game.id } });
    });

  return (
    <ScrollView contentContainerStyle={s.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={s.screen}>
      <Segments<Kind> label="Kind of game" options={[{ key: 'checkin', label: 'Daily check-in' }, { key: 'question', label: 'Question of the day' }]} value={kind} onChange={setKind} />
      <Text style={s.hint}>
        {kind === 'checkin' ? 'Everyone says each day whether they did it. A point for every yes, and a bonus for three days in a row.' : 'One question a day about all of you, like who would lose their passport first. You see what everyone said once you answer. A point for every day you answer, and a bonus for three days in a row.'}
      </Text>
      <Field label={kind === 'checkin' ? 'Name the game' : 'Name the game (optional)'} maxLength={60} onChangeText={setTitle} placeholder={kind === 'checkin' ? 'Run club' : QUESTION} value={title} />
      {kind === 'checkin' ? (
        <>
          <Field label="What are you doing every day?" maxLength={80} onChangeText={setActivity} placeholder="Did you run today?" value={activity} />
          <Field label="Count something? (optional)" maxLength={20} onChangeText={setUnit} placeholder="km, pages, glasses" value={unit} />
        </>
      ) : null}
      <Segments<'1' | '2' | '4'> label="How long" options={WEEK_CHOICES} value={weeks} onChange={setWeeks} />
      <View style={{ gap: 6 }}>
        <View style={s.line}>
          <Text style={s.label}>Starts</Text>
          <InfoButton title="When a day ends" message="Each person’s day ends at their own midnight. A game can start today or later. A bubble can run two games at a time." />
        </View>
        <Segments<Start> label="Starts" options={[{ key: 'today', label: 'Today' }, { key: 'tomorrow', label: 'Tomorrow' }, { key: 'week', label: 'In a week' }]} value={start} onChange={setStart} />
        <Text style={s.hint}>Runs {shortDay(startsOn)} – {shortDay(addDays(startsOn, Number(weeks) * 7 - 1))}.</Text>
      </View>
      {action.problem ? <Text accessibilityRole="alert" style={s.error}>{action.problem}</Text> : null}
      <Button label="Start the game" busy={action.busy} disabled={!complete} onPress={make} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 18, padding: 16, paddingBottom: 280 },
  hint: { color: colors.quiet, fontSize: 14 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 15 },
});
