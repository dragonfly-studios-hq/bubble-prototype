import { toBubbleError, type PersonPage } from '@bubble/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { api } from '@/lib/supabase';

/** Someone's page, read again each time it comes into view. A failed refresh keeps what is shown. */
export function usePerson(userId: string | undefined) {
  const [person, setPerson] = useState<PersonPage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setPerson(await api.getPerson(userId));
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, [userId]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  return { person, problem, refresh };
}
