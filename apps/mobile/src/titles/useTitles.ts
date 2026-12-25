import { toBubbleError, type TitlesPage } from '@bubble/shared';
import { useCallback, useState } from 'react';

import { deviceTimeZone } from '@/events/rules';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';

/** A bubble's titles. A failed refresh keeps what is shown. */
export function useTitles(bubbleId: string) {
  const [page, setPage] = useState<TitlesPage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setPage(await api.getTitles(bubbleId, deviceTimeZone()));
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, [bubbleId]);

  useLive(['titles', 'events', 'list', 'members'], refresh, bubbleId);
  return { page, problem, refresh };
}
