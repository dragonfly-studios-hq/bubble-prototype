import type { Bubble, GameRound, Leaderboard, ReportTarget } from '@bubble/shared';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { gameLine, points, shortDay, localDay } from '@/games/rules';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';
import { Answers } from '@/questions/Answers';
import { QuestionCard } from '@/questions/QuestionCard';
import { dayLabel } from '@/questions/rules';
import { ReportMore } from '@/safety/ReportMore';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Section } from '@/ui/Section';
import { Segments } from '@/ui/Segments';
import { useAction } from '@/ui/useAction';

/** One game: today's check-in or question, the leaderboard, what everyone said before today and, for hosts, the controls. */
export default function GamePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { account } = useAccount();
  const { session } = useAuth();
  const [round, setRound] = useState<GameRound | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(() => {
    const today = localDay();
    return Promise.all([api.getRound(id, today), api.getLeaderboard(id, today)]).then(
      ([r, b]) => {
        setRound(r);
        setBoard(b);
      },
      () => setMissing(true),
    );
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLive(['question', 'members'], () => void load(), round?.game.bubbleId);

  if (missing) return <Text style={s.empty}>This game is gone.</Text>;
  if (!round || !board) return <View style={s.screen} />;
  const game = round.game;
  const bubble = account?.bubbles.find((b) => b.id === game.bubbleId);
  const userId = session?.user.id ?? '';
  const isAdmin = bubble?.role === 'admin';
  const kind = game.kind === 'checkin' ? 'Daily check-in' : 'Question of the day';

  return (
    <ScrollView contentContainerStyle={s.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={s.screen}>
      <Stack.Screen options={{ title: game.title }} />
      <View style={{ gap: 4 }}>
        {game.title === kind ? null : <Text style={s.kicker}>{kind}</Text>}
        <Text style={s.sub}>
          {shortDay(game.startsOn)} – {shortDay(game.endsOn)} · {game.players} playing{game.endedEarly ? ' · ended early' : ''}
        </Text>
        {game.state !== 'running' ? <Text style={s.sub}>{gameLine(game)}</Text> : null}
      </View>

      {game.state === 'running' ? (game.kind === 'checkin' ? <CheckIn round={round} onChange={setRound} onDone={load} /> : bubble ? <Today bubble={bubble} round={round} userId={userId} onChange={setRound} onDone={load} /> : null) : null}

      <Section title="Leaderboard" hint={game.state === 'running' ? 'A point for every day you play. Three days in a row earns a bonus point.' : undefined}>
        {board.rows.length === 0 ? <Text style={s.sub}>Nobody has scored yet.</Text> : null}
        {board.rows.map((row) => (
          <View key={row.userId} style={s.row}>
            <Text style={s.rank}>{row.rank}</Text>
            <Text numberOfLines={1} style={[s.name, row.userId === userId && { fontWeight: '800' }]}>{row.name}</Text>
            <Text style={s.points}>{points(row.points)}</Text>
          </View>
        ))}
      </Section>

      {round.past.length > 0 ? (
        <Section title="Before today">
          {round.past.map((entry) => (
            <View key={entry.id} style={{ gap: 6, paddingBottom: 14 }}>
              <View style={s.when}>
                <Text style={s.sub}>{dayLabel(entry.day, round.today)}</Text>
                {entry.author && entry.author.userId !== userId ? <ReportMore target={{ words: 'question', id: entry.id }} name={`${entry.author.displayName}’s question`} /> : null}
              </View>
              <Text style={s.q}>{entry.prompt}</Text>
              <Answers question={entry} userId={userId} />
            </View>
          ))}
        </Section>
      ) : null}

      {isAdmin ? <HostControls round={round} onDone={load} /> : null}
    </ScrollView>
  );
}

function CheckIn({ round, onChange, onDone }: { round: GameRound; onChange(r: GameRound): void; onDone(): Promise<void> }) {
  const { game } = round;
  const action = useAction();
  const mine = round.checkin;
  const [done, setDone] = useState<'yes' | 'no'>(mine ? (mine.done ? 'yes' : 'no') : 'yes');
  const [amount, setAmount] = useState(mine?.amount != null ? String(mine.amount) : '');
  const number = amount.trim() === '' ? null : Number(amount);
  const valid = number === null || (Number.isFinite(number) && number >= 0);
  const send = () =>
    void action.run(async () => {
      onChange(await api.checkIn(game.id, done === 'yes', done === 'yes' ? number : null, localDay()));
      await onDone();
    });
  return (
    <Section title="Today">
      <Text style={s.q}>{game.activity}</Text>
      <Segments<'yes' | 'no'> label="Did you?" options={[{ key: 'yes', label: 'Yes, I did' }, { key: 'no', label: 'Not today' }]} value={done} onChange={setDone} />
      {done === 'yes' && game.unit ? <Field keyboardType="decimal-pad" label={`How many ${game.unit}? (optional)`} onChangeText={setAmount} value={amount} /> : null}
      {action.problem ? <Text accessibilityRole="alert" style={s.error}>{action.problem}</Text> : null}
      <Button label={mine ? 'Update today' : 'Check in'} busy={action.busy} disabled={!valid} onPress={send} />
      {mine && round.streak ? <Text style={s.sub}>{round.streak} {round.streak === 1 ? 'day' : 'days'} in a row</Text> : null}
    </Section>
  );
}

type TodayProps = { round: GameRound; bubble: Bubble; userId: string; onChange(r: GameRound): void; onDone(): Promise<void> };

/** Today's question. One tap answers it, and then you see what everyone said. Anyone can line up one of their own. */
function Today({ round, bubble, userId, onChange, onDone }: TodayProps) {
  const router = useRouter();
  const action = useAction();
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const { question } = round;
  if (!question) return <Text style={s.sub}>{bubble.members.length < 2 ? 'Questions start once there are two of you.' : 'No question today.'}</Text>;
  const mine = question.author?.userId === userId;
  const mayRemove = mine || (bubble.role === 'admin' && (question.author !== null || question.kind === 'list'));
  const answer = (key: string) =>
    void action.run(async () => {
      // If the day turned over or it was taken back, show what is there now.
      onChange(await api.answerGameQuestion(question.id, key, localDay()).catch(async (error) => { await onDone(); throw error; }));
      await onDone();
    });
  const remove = () =>
    Alert.alert('Remove this question?', 'Its answers go too, and another question takes its place.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void action.run(async () => { await api.removeQuestion(question.id); await onDone(); }) },
    ]);
  return (
    <View style={{ gap: 12 }}>
      <View style={s.wide}><QuestionCard bubble={bubble} busy={action.busy} question={question} userId={userId} onAnswer={answer} /></View>
      {round.streak ? <Text style={s.sub}>{round.streak} {round.streak === 1 ? 'day' : 'days'} in a row</Text> : null}
      {action.problem ? <Text accessibilityRole="alert" style={s.error}>{action.problem}</Text> : null}
      <View>
        <Button label="Ask your own" variant="quiet" onPress={() => router.push({ pathname: '/write-question/[bubbleId]', params: { bubbleId: bubble.id } })} />
        {question.author && !mayRemove ? <Button label="Report this question" variant="quiet" onPress={() => setReporting({ words: 'question', id: question.id })} /> : null}
        {mayRemove ? <Button label="Remove this question" variant="danger" onPress={remove} /> : null}
      </View>
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

function HostControls({ round: { game }, onDone }: { round: GameRound; onDone(): Promise<void> }) {
  const router = useRouter();
  const action = useAction();
  const running = game.state !== 'complete';
  const end = () =>
    Alert.alert('End this game?', 'Scores stay and the winner is announced.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'End game', onPress: () => void action.run(async () => { await api.endGame(game.id); await onDone(); }) },
    ]);
  const remove = () =>
    Alert.alert('Delete this game?', 'Its scores go with it.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void action.run(async () => { await api.deleteGame(game.id); router.back(); }) },
    ]);

  return (
    <Section title="Host controls">
      {action.problem ? <Text accessibilityRole="alert" style={s.error}>{action.problem}</Text> : null}
      {running ? <Button label="End game" variant="soft" onPress={end} /> : null}
      <Button label="Delete game" variant="danger" onPress={remove} />
    </Section>
  );
}

const s = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 22, padding: 16, paddingBottom: 280 },
  empty: { color: colors.quiet, fontSize: 16, padding: 24, textAlign: 'center' },
  kicker: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  sub: { color: colors.quiet, fontSize: 14 },
  q: { color: colors.ink, fontSize: 19, fontWeight: '600', lineHeight: 25 },
  error: { color: colors.danger, fontSize: 15 },
  // The card brings its own margins.
  wide: { marginHorizontal: -16 },
  when: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 28 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  rank: { color: colors.quiet, fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '700', textAlign: 'center', width: 24 },
  name: { color: colors.ink, flex: 1, fontSize: 17 },
  points: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
});
