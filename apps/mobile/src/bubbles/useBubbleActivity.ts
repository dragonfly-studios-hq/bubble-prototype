import type { BubbleActivity } from '@bubble/shared';
import { useCallback, useMemo, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

/**
 * What is new in each of your bubbles and its latest activity, by bubble id. A failed refresh keeps what is shown;
 * the list then simply has no news until the next one succeeds.
 */
export function useBubbleActivity() {
  const [list, setList] = useState<BubbleActivity[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      setList(await api.listBubbleActivity());
    } catch {
      return;
    }
  }, []);

  useLive(['feed', 'events', 'members', 'chat'], refresh);

  const activity = useMemo(() => new Map((list ?? []).map((entry) => [entry.bubbleId, entry])), [list]);
  return { activity, ready: list !== null, refresh };
}
