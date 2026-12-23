import { toBubbleError, type Post } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { appendPage, refreshWindow, type Feed } from './rules';

const PAGE = 20;
const MAX_WINDOW = 50;

type State = { status: 'loading' | 'ready' | 'error'; feed: Feed; problem: string | null; code: string | null; loadingMore: boolean };

/** Newest-first feed with a keyset cursor. `refresh` keeps the pages already loaded, up to the server's page limit. */
export function useFeed(bubbleId: string) {
  const [state, setState] = useState<State>({
    status: 'loading',
    feed: { items: [], cursor: null },
    problem: null,
    code: null,
    loadingMore: false,
  });
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const loadingMore = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const size = Math.min(MAX_WINDOW, Math.max(PAGE, latest.current.feed.items.length));
      const page = await api.listFeed(bubbleId, { limit: size });
      setState((current) => ({
        ...current,
        status: 'ready',
        feed: refreshWindow(current.feed, page),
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
  }, [bubbleId]);

  useLive(['feed', 'members'], refresh, bubbleId);

  const loadMore = useCallback(async () => {
    const { feed, status } = latest.current;
    if (status !== 'ready' || !feed.cursor || loadingMore.current) return;
    loadingMore.current = true;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await api.listFeed(bubbleId, { before: feed.cursor, limit: PAGE });
      setState((current) => ({ ...current, feed: appendPage(current.feed, page), problem: null, code: null }));
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, problem: failure.message, code: failure.code }));
    } finally {
      loadingMore.current = false;
      setState((current) => ({ ...current, loadingMore: false }));
    }
  }, [bubbleId]);

  const setReactions = useCallback((postId: string, reactions: Post['reactions']) => {
    setState((current) => ({
      ...current,
      feed: { ...current.feed, items: current.feed.items.map((p) => (p.id === postId ? { ...p, reactions } : p)) },
    }));
  }, []);

  return { ...state, items: state.feed.items, hasMore: state.feed.cursor !== null, refresh, loadMore, setReactions };
}
