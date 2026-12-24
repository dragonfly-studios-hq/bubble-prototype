import { toBubbleError, type CatchUpCursor, type CatchUpItem } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

const MAX_PAGE = 50;

type State = {
  status: 'loading' | 'ready' | 'error';
  items: CatchUpItem[];
  unread: number;
  cursor: CatchUpCursor | null;
  problem: string | null;
  loadingMore: boolean;
};

/**
 * What others posted or planned in your bubbles, newest first. `pageSize` is how many load at a time. With
 * `keepUnread`, an item that arrived unread stays marked while the screen is open even after `markSeen`, so the
 * page can mark everything seen as soon as it opens without the dots vanishing under the reader.
 * A failed refresh keeps what is already shown.
 */
export function useCatchUp(pageSize: number, keepUnread = false) {
  const [state, setState] = useState<State>({ status: 'loading', items: [], unread: 0, cursor: null, problem: null, loadingMore: false });
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const busy = useRef(false);
  const stuck = useRef(new Set<string>());

  const remember = useCallback(
    (items: CatchUpItem[]) => {
      if (!keepUnread) return items;
      for (const item of items) if (item.unread) stuck.current.add(item.id);
      return items.map((item) => (stuck.current.has(item.id) ? { ...item, unread: true } : item));
    },
    [keepUnread],
  );

  const refresh = useCallback(async () => {
    try {
      const size = Math.min(MAX_PAGE, Math.max(pageSize, latest.current.items.length));
      const page = await api.listCatchUp({ limit: size });
      setState((current) => ({ ...current, status: 'ready', items: remember(page.items), unread: page.unread, cursor: page.nextCursor, problem: null }));
    } catch (error) {
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: toBubbleError(error).message }));
    }
  }, [pageSize, remember]);

  useLive(['feed', 'events', 'members'], refresh);

  const loadMore = useCallback(async () => {
    const { cursor, status } = latest.current;
    if (status !== 'ready' || !cursor || busy.current) return;
    busy.current = true;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await api.listCatchUp({ before: cursor, limit: pageSize });
      setState((current) => {
        const seen = new Set(current.items.map((i) => i.id));
        return {
          ...current,
          items: [...current.items, ...remember(page.items.filter((i) => !seen.has(i.id)))],
          unread: page.unread,
          cursor: page.nextCursor,
          problem: null,
        };
      });
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      busy.current = false;
      setState((current) => ({ ...current, loadingMore: false }));
    }
  }, [pageSize, remember]);

  /** Marks everything seen. Failing quietly is fine: it is only a marker and the next visit tries again. */
  const markSeen = useCallback(async () => {
    try {
      await api.markCatchUpSeen();
    } catch {
      return;
    }
    setState((current) => ({ ...current, unread: 0, items: keepUnread ? current.items : current.items.map((i) => ({ ...i, unread: false })) }));
  }, [keepUnread]);

  return { ...state, hasMore: state.cursor !== null, refresh, loadMore, markSeen };
}
