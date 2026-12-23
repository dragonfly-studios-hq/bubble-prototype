import { toBubbleError, type Introduction } from '@bubble/shared';
import { useCallback, useEffect, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

/** Introductions waiting for this person's answer. A failed refresh keeps what is already shown. */
export function useIntroductions() {
  const [introductions, setIntroductions] = useState<Introduction[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setIntroductions(await api.listIntroductions());
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, []);

  useEffect(() => {
    let live = true;
    api
      .listIntroductions()
      .then((list) => live && setIntroductions(list))
      .catch((error) => live && setProblem(toBubbleError(error).message));
    return () => {
      live = false;
    };
  }, []);
  // A new introduction, or one answered elsewhere, changes the list; so can a block or a shared bubble ending.
  useLive(['introductions', 'dm', 'members'], () => void refresh());

  return { introductions, problem, refresh };
}
