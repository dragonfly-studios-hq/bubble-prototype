import { toBubbleError, type DmListCursor, type DmThread } from '@bubble/shared';
import { useCallback, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

type State = {
  status: 'loading' | 'ready' | 'error';
  items: DmThread[];
  nextCursor: DmListCursor | null;
  unreadTotal: number;
  problem: string | null;
};

/** The conversation list, newest first. A failed refresh keeps what is already on screen. */
export function useInbox() {
  const [state, setState] = useState<State>({ status: 'loading', items: [], nextCursor: null, unreadTotal: 0, problem: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const page = await api.listDms();
      setState({ status: 'ready', items: page.items, nextCursor: page.nextCursor, unreadTotal: page.unreadTotal, problem: null });
    } catch (error) {
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: toBubbleError(error).message }));
    }
  }, []);

  useLive(['dm'], refresh);

  const loadMore = useCallback(async () => {
    if (!state.nextCursor || busy.current) return;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await api.listDms({ before: state.nextCursor });
      setState((current) => {
        const seen = new Set(current.items.map((t) => t.id));
        return {
          ...current,
          items: [...current.items, ...page.items.filter((t) => !seen.has(t.id))],
          nextCursor: page.nextCursor,
          unreadTotal: page.unreadTotal,
        };
      });
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  }, [state.nextCursor]);

  return { ...state, loadingMore, refresh, loadMore };
}
