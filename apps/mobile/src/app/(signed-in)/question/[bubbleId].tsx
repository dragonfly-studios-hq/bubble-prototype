import { toBubbleError, type Question, type ReportTarget } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { Block } from '@/home/Block';
import { api } from '@/lib/supabase';
import { Answers } from '@/questions/Answers';
import { QuestionCard } from '@/questions/QuestionCard';
import { dayLabel } from '@/questions/rules';
import { useQuestions } from '@/questions/useQuestions';
import { ReportMore } from '@/safety/ReportMore';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';

const PAGE = 10;

/** One bubble's daily question, the ones before it, and a way to ask your own. */
export default function QuestionScreen() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const { session } = useAuth();
  const today = useQuestions(bubbleId);
  const action = useAction();
  const [past, setPast] = useState<Question[]>([]);
  const [more, setMore] = useState(false);
  const [pastProblem, setPastProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const { refresh } = today;

  const loadPast = useCallback(
    async (before?: string) => {
      try {
        const page = await api.listPastQuestions(bubbleId, { before, limit: PAGE });
        setPast((current) => (before ? [...current, ...page] : page));
        setMore(page.length === PAGE);
        setPastProblem(null);
      } catch (error) {
        setPastProblem(toBubbleError(error).message);
      }
    },
    [bubbleId],
  );
  useFocusEffect(
    useCallback(() => {
      void refresh();
      void loadPast();
    }, [refresh, loadPast]),
  );

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  const userId = session?.user.id;
  if (!bubble || !userId) return <Redirect href="/" />;

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), loadPast()]);
    } finally {
      setRefreshing(false);
    }
  }

  const question = today.questions[0];
  const mayRemove = question && (question.author?.userId === userId || (bubble.role === 'admin' && (question.author !== null || question.kind === 'list')));
  const remove = () =>
    Alert.alert('Remove this question?', 'Its answers go too, and another question takes its place.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void action.run(async () => {
            await api.removeQuestion(question!.id);
            await refresh();
          }),
      },
    ]);

  const problem = action.problem ?? today.problem ?? pastProblem;
  return (
    <ScrollView
      contentContainerStyle={styles.body}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      style={styles.screen}>
      {question ? (
        <QuestionCard bubble={bubble} busy={today.answering} question={question} userId={userId} onAnswer={(key) => void today.answer(question, key)} />
      ) : today.ready && !today.problem ? (
        <Text style={styles.copy}>{bubble.members.length < 2 ? 'Questions start once there are two of you.' : 'No question today.'}</Text>
      ) : !today.ready ? (
        <ActivityIndicator color={colors.brand} />
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <View>
        {bubble.members.length > 1 ? (
          <Button label="Ask your own" variant="quiet" onPress={() => router.push({ pathname: '/write-question/[bubbleId]', params: { bubbleId } })} />
        ) : null}
        {question?.author && !mayRemove ? <Button label="Report this question" variant="quiet" onPress={() => setReporting({ words: 'question', id: question.id })} /> : null}
        {mayRemove ? <Button label="Remove this question" variant="danger" busy={action.busy} onPress={remove} /> : null}
      </View>
      {past.length > 0 ? (
        <Block title="Before today">
          <View style={styles.past}>
            {past.map((entry) => (
              <View key={entry.id} style={styles.entry}>
                <View style={styles.when}>
                  <Text style={styles.day}>{dayLabel(entry.day, question?.day)}</Text>
                  {entry.author && entry.author.userId !== userId ? <ReportMore target={{ words: 'question', id: entry.id }} name={`${entry.author.displayName}’s question`} /> : null}
                </View>
                <Text style={styles.prompt}>{entry.prompt}</Text>
                <Answers question={entry} userId={userId} />
              </View>
            ))}
            {more ? <Button label="Show more" variant="quiet" onPress={() => void loadPast(past.at(-1)!.day)} /> : null}
          </View>
        </Block>
      ) : null}
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 18, paddingBottom: 48, paddingTop: 12 },
  copy: { color: colors.quiet, fontSize: 16, padding: 24, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15, paddingHorizontal: 16 },
  past: { gap: 26, paddingHorizontal: 16, paddingTop: 8 },
  entry: { gap: 6 },
  when: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 28 },
  day: { color: colors.quiet, fontSize: 14 },
  prompt: { color: colors.ink, fontSize: 18, fontWeight: '600', marginBottom: 4 },
});
