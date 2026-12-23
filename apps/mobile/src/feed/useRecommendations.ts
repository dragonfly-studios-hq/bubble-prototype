import { toBubbleError, type ActivityType, type FeedCursor, type Recommendation } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

const PAGE = 20;

type State = {
  /** The filter these results belong to; results for another filter are never shown. */
  type: ActivityType | null;
  status: 'loading' | 'ready' | 'error';
  items: Recommendation[];
  cursor: FeedCursor | null;
  problem: string | null;
  code: string | null;
  loadingMore: boolean;
};

/** Newest-first recommendation history for a bubble, optionally for one activity type. */
export function useRecommendations(bubbleId: string, type: ActivityType | null) {
  const [state, setState] = useState<State>({ type, status: 'loading', items: [], cursor: null, problem: null, code: null, loadingMore: false });
  const wanted = useRef(type);
  const latest = useRef(state);
  const loadingMore = useRef(false);
  useEffect(() => {
    wanted.current = type;
    latest.current = state;
  });

  const refresh = useCallback(async () => {
    try {
      const page = await api.listRecommendations(bubbleId, { type, limit: PAGE });
      if (wanted.current !== type) return;
      setState((current) => ({ ...current, type, status: 'ready', items: page.items, cursor: page.nextCursor, problem: null, code: null }));
    } catch (error) {
      if (wanted.current !== type) return;
      const failure = toBubbleError(error);
      setState((current) => ({
        ...current,
        type,
        status: current.type === type && current.status === 'ready' ? 'ready' : 'error',
        problem: failure.message,
        code: failure.code,
      }));
    }
  }, [bubbleId, type]);

  useLive(['feed', 'members'], refresh, bubbleId);

  const loadMore = useCallback(async () => {
    const { cursor, status, type: shown } = latest.current;
    if (status !== 'ready' || shown !== type || !cursor || loadingMore.current) return;
    loadingMore.current = true;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await api.listRecommendations(bubbleId, { type, before: cursor, limit: PAGE });
      if (wanted.current !== type) return;
      setState((current) => {
        const seen = new Set(current.items.map((e) => e.postId));
        return { ...current, items: [...current.items, ...page.items.filter((e) => !seen.has(e.postId))], cursor: page.nextCursor, problem: null, code: null };
      });
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, problem: failure.message, code: failure.code }));
    } finally {
      loadingMore.current = false;
      setState((current) => ({ ...current, loadingMore: false }));
    }
  }, [bubbleId, type]);

  const current = state.type === type;
  return {
    status: current ? state.status : ('loading' as const),
    items: current ? state.items : [],
    hasMore: current && state.cursor !== null,
    problem: state.problem,
    code: state.code,
    loadingMore: state.loadingMore,
    refresh,
    loadMore,
  };
}
