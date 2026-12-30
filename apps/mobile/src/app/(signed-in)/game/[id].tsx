import type { GameRound, Leaderboard } from '@bubble/shared';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { gameLine, points, questionReady, shortDay, localDay } from '@/games/rules';
import { useGameAiOn } from '@/games/useGameAi';
import { api, gameQuestions } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Section } from '@/ui/Section';
import { Segments } from '@/ui/Segments';
import { useAction } from '@/ui/useAction';

/** One game: today's check-in or question, the answers to past questions, the leaderboard and, for hosts, the controls. */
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

  if (missing) return <Text style={s.empty}>This game is gone.</Text>;
  if (!round || !board) return <View style={s.screen} />;
  const game = round.game;
  const isAdmin = account?.bubbles.find((b) => b.id === game.bubbleId)?.role === 'admin';

  return (
    <ScrollView contentContainerStyle={s.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={s.screen}>
      <Stack.Screen options={{ title: game.title }} />
      <View style={{ gap: 4 }}>
        <Text style={s.kicker}>{game.kind === 'checkin' ? 'Daily check-in' : `Question of the day · ${game.theme}`}</Text>
        <Text style={s.sub}>
          {shortDay(game.startsOn)} – {shortDay(game.endsOn)} · {game.players} playing{game.endedEarly ? ' · ended early' : ''}
        </Text>
        {game.state !== 'running' ? <Text style={s.sub}>{gameLine(game)}</Text> : null}
      </View>

      {game.state === 'running' ? (game.kind === 'checkin' ? <CheckIn round={round} onChange={setRound} onDone={load} /> : <Question round={round} onChange={setRound} onDone={load} />) : null}

      {game.kind === 'question' && round.past.length > 0 ? (
        <Section title="Past questions">
          {round.past.map((q) => (
            <View key={q.id} style={s.past}>
              <Text style={s.q}>{q.text}</Text>
              {q.options.map((option, i) => (
                <Text key={option + i} style={[s.opt, i === q.answer && s.right, i === q.myChoice && i !== q.answer && s.wrong]}>
                  {i === q.answer ? '✓ ' : i === q.myChoice ? '✗ ' : ''}
                  {option}
                </Text>
              ))}
              <Text style={s.sub}>{q.right} of {q.answered} got it{q.myChoice === null ? ' · you didn’t answer' : ''}</Text>
            </View>
          ))}
        </Section>
      ) : null}

      <Section title="Leaderboard" hint={game.state === 'running' ? 'A point for every check-in or right answer. Three days in a row earns a bonus point.' : undefined}>
        {board.rows.length === 0 ? <Text style={s.sub}>Nobody has scored yet.</Text> : null}
        {board.rows.map((row) => (
          <View key={row.userId} style={s.row}>
            <Text style={s.rank}>{row.rank}</Text>
            <Text numberOfLines={1} style={[s.name, row.userId === session?.user.id && { fontWeight: '800' }]}>{row.name}</Text>
            <Text style={s.points}>{points(row.points)}</Text>
          </View>
        ))}
      </Section>

      {isAdmin ? <HostControls round={round} onChange={setRound} onDone={load} /> : null}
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

function Question({ round, onChange, onDone }: { round: GameRound; onChange(r: GameRound): void; onDone(): Promise<void> }) {
  const action = useAction();
  const q = round.question;
  if (!q) return <Section title="Today"><Text style={s.sub}>No question today.</Text></Section>;
  const answered = q.myChoice !== null;
  const answer = (choice: number) =>
    void action.run(async () => {
      onChange(await api.answerGameQuestion(q.id, choice, localDay()));
      await onDone();
    });
  return (
    <Section title="Today’s question" hint={answered ? 'The answer is revealed tomorrow.' : 'You get one try.'}>
      <Text style={s.q}>{q.text}</Text>
      {q.options.map((option, i) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={option}
          accessibilityState={{ disabled: answered || action.busy, selected: q.myChoice === i }}
          disabled={answered || action.busy}
          key={option + i}
          onPress={() => answer(i)}
          style={({ pressed }) => [s.choice, q.myChoice === i && s.picked, pressed && { opacity: 0.7 }]}>
          <Text style={s.choiceText}>{option}</Text>
        </Pressable>
      ))}
      {action.problem ? <Text accessibilityRole="alert" style={s.error}>{action.problem}</Text> : null}
    </Section>
  );
}

function HostControls({ round, onChange, onDone }: { round: GameRound; onChange(r: GameRound): void; onDone(): Promise<void> }) {
  const { game } = round;
  const router = useRouter();
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [right, setRight] = useState<number | null>(null);
  const running = game.state !== 'complete';
  const aiOn = useGameAiOn(game.kind === 'question' && running);
  const [wrote, setWrote] = useState<number | null>(null);
  const filled = options.map((o) => o.trim());
  // Blank answers are left out, so the right one is counted among the filled ones.
  const index = right === null ? null : filled.slice(0, right).filter(Boolean).length;
  const ready = questionReady(text, options, right);

  const addQuestion = () =>
    void action.run(async () => {
      onChange(await api.queueQuestion(game.id, text, filled.filter(Boolean), index ?? 0));
      setText('');
      setOptions(['', '', '', '']);
      setRight(null);
      setAdding(false);
      await onDone();
    });
  const swap = () => void action.run(async () => onChange(await api.swapQuestion(game.id, localDay())));
  const writeWithFizz = () =>
    void action.run(async () => {
      setWrote(await gameQuestions.write(game.id));
      await onDone();
    });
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
      {game.kind === 'question' && running ? (
        <>
          {game.queued > 0 ? <Text style={s.sub}>{game.queued} {game.queued === 1 ? 'question is' : 'questions are'} waiting.</Text> : null}
          {adding ? (
            <View style={{ gap: 12 }}>
              <Field label="Your question" maxLength={200} multiline onChangeText={setText} value={text} />
              {options.map((option, i) => (
                <View key={i} style={s.optionRow}>
                  <Pressable accessibilityRole="radio" accessibilityLabel={`Answer ${i + 1} is right`} accessibilityState={{ selected: right === i }} hitSlop={8} onPress={() => setRight(i)} style={[s.radio, right === i && s.radioOn]} />
                  <View style={{ flex: 1 }}>
                    <Field label={i < 2 ? `Answer ${i + 1}` : `Answer ${i + 1} (optional)`} maxLength={80} onChangeText={(v) => setOptions((all) => all.map((o, j) => (j === i ? v : o)))} value={option} />
                  </View>
                </View>
              ))}
              <Text style={s.sub}>Tap the circle beside the right answer.</Text>
              <Button label="Add question" busy={action.busy} disabled={!ready} onPress={addQuestion} />
              <Button label="Cancel" variant="quiet" onPress={() => setAdding(false)} />
            </View>
          ) : (
            <>
              <Button label="Write a question" variant="soft" onPress={() => setAdding(true)} />
              {aiOn ? <Button label="Ask Fizz for questions" variant="soft" busy={action.busy} onPress={writeWithFizz} /> : null}
              {wrote ? <Text style={s.sub}>Fizz added {wrote} {wrote === 1 ? 'question' : 'questions'} after yours.</Text> : null}
              {game.state === 'running' && round.question && round.question.myChoice === null ? <Button label="Swap today’s question" variant="soft" busy={action.busy} onPress={swap} /> : null}
            </>
          )}
        </>
      ) : null}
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
  choice: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, minHeight: 52, justifyContent: 'center', paddingHorizontal: 16 },
  picked: { borderColor: colors.ink, borderWidth: 2 },
  choiceText: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  past: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 4, padding: 14 },
  opt: { color: colors.ink, fontSize: 15 },
  right: { fontWeight: '800' },
  wrong: { color: colors.danger },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
  rank: { color: colors.quiet, fontSize: 16, fontVariant: ['tabular-nums'], fontWeight: '700', textAlign: 'center', width: 24 },
  name: { color: colors.ink, flex: 1, fontSize: 17 },
  points: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '600' },
  optionRow: { alignItems: 'flex-end', flexDirection: 'row', gap: 12 },
  radio: { borderColor: colors.ink, borderRadius: 12, borderWidth: 2, height: 24, marginBottom: 12, width: 24 },
  radioOn: { backgroundColor: colors.ink },
});
