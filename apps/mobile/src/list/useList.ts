import { toBubbleError, type ListItem } from '@bubble/shared';
import { useCallback, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

type State = { status: 'loading' | 'ready' | 'error'; items: ListItem[]; problem: string | null; code: string | null };

/** A bubble's List, best first in each ranking. A failed refresh keeps what is shown. */
export function useList(bubbleId: string) {
  const [state, setState] = useState<State>({ status: 'loading', items: [], problem: null, code: null });

  const refresh = useCallback(async () => {
    try {
      setState({ status: 'ready', items: await api.getList(bubbleId), problem: null, code: null });
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: failure.message, code: failure.code }));
    }
  }, [bubbleId]);

  useLive(['list'], refresh, bubbleId);
  return { ...state, refresh };
}
