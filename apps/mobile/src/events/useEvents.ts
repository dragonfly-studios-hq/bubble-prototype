import { toBubbleError, type EventScope } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { appendPage, type EventList } from './rules';

const PAGE = 20;

type State = { status: 'loading' | 'ready' | 'error'; list: EventList; problem: string | null; code: string | null; loadingMore: boolean };

const empty = (): State => ({ status: 'loading', list: { items: [], cursor: null }, problem: null, code: null, loadingMore: false });

/** One tab of a bubble's events, with a keyset cursor. Switching tabs starts from a fresh list. */
export function useEvents(bubbleId: string, scope: EventScope) {
  const [state, setState] = useState<State>(empty);
  const key = `${bubbleId}:${scope}`;
  const [shown, setShown] = useState(key);
  if (shown !== key) {
    setShown(key);
    setState(empty());
  }
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const size = Math.min(50, Math.max(PAGE, latest.current.list.items.length));
      const page = await api.listEvents(bubbleId, scope, { limit: size });
      setState((current) => ({
        ...current,
        status: 'ready',
        list: { items: page.items, cursor: page.nextCursor },
        problem: null,
        code: null,
      }));
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({
        ...current,
        status: current.status === 'ready' ? 'ready' : 'error',
        problem: failure.message,
        code: failure.code,
      }));
    }
  }, [bubbleId, scope]);

  useLive(['events', 'members'], refresh, bubbleId);

  const loadMore = useCallback(async () => {
    const { list, status } = latest.current;
    if (status !== 'ready' || !list.cursor || busy.current) return;
    busy.current = true;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await api.listEvents(bubbleId, scope, { after: list.cursor, limit: PAGE });
      setState((current) => ({ ...current, list: appendPage(current.list, page), problem: null, code: null }));
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, problem: failure.message, code: failure.code }));
    } finally {
      busy.current = false;
      setState((current) => ({ ...current, loadingMore: false }));
    }
  }, [bubbleId, scope]);

  return { ...state, items: state.list.items, hasMore: state.list.cursor !== null, refresh, loadMore };
}
