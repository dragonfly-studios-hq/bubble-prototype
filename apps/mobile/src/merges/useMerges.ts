import { toBubbleError, type Merges } from '@bubble/shared';
import { useCallback, useState } from 'react';

import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';

const NONE: Merges = { asks: [], offers: [], popped: [], sent: [] };

/** Merges waiting for you. Home does without them when they can't be read; other screens can say why. */
export function useMerges() {
  const [merges, setMerges] = useState<Merges>(NONE);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setMerges(await api.listMerges());
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    } finally {
      setReady(true);
    }
  }, []);
  useLive(['merge', 'members'], refresh);
  return { merges, ready, problem, refresh };
}
