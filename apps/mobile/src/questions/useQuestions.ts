import { toBubbleError, type Question } from '@bubble/shared';
import { useCallback, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

/**
 * Today's question in each of your bubbles, or in one of them. A failed refresh keeps what is shown; a screen that
 * only shows a question in passing can ignore `problem`.
 */
export function useQuestions(bubbleId?: string) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [answering, setAnswering] = useState(false);
  const [settled, setSettled] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setQuestions(await api.listQuestions(Intl.DateTimeFormat().resolvedOptions().timeZone ?? null, bubbleId));
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    } finally {
      setSettled(true);
    }
  }, [bubbleId]);

  useLive(['question', 'members'], refresh, bubbleId);

  const answer = useCallback(
    async (question: Question, key: string) => {
      setAnswering(true);
      setProblem(null);
      try {
        const saved = await api.answerQuestion(question.id, key);
        setQuestions((current) => (current ?? []).map((q) => (q.id === saved.id ? saved : q)));
        return true;
      } catch (error) {
        // Most likely the day turned over, or the question was taken back: show what is there now.
        await refresh();
        setProblem(toBubbleError(error).message);
        return false;
      } finally {
        setAnswering(false);
      }
    },
    [refresh],
  );

  return { questions: questions ?? [], ready: settled, problem, answering, refresh, answer };
}
