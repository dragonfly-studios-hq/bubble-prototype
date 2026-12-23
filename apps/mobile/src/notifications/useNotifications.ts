import { toBubbleError, type Notification, type NotificationListCursor } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

type State = {
  status: 'loading' | 'ready' | 'error';
  items: Notification[];
  nextCursor: NotificationListCursor | null;
  unread: number;
  problem: string | null;
};

/** The notification list, newest first. A failed refresh keeps what is already on screen. */
export function useNotifications() {
  const [state, setState] = useState<State>({ status: 'loading', items: [], nextCursor: null, unread: 0, problem: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const page = await api.listNotifications();
      setState({ status: 'ready', items: page.items, nextCursor: page.nextCursor, unread: page.unread, problem: null });
    } catch (error) {
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: toBubbleError(error).message }));
    }
  }, []);

  useLive(['notifications'], refresh);

  const loadMore = useCallback(async () => {
    if (!state.nextCursor || busy.current) return;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await api.listNotifications({ before: state.nextCursor });
      setState((current) => {
        const seen = new Set(current.items.map((n) => n.id));
        return { ...current, items: [...current.items, ...page.items.filter((n) => !seen.has(n.id))], nextCursor: page.nextCursor, unread: page.unread };
      });
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  }, [state.nextCursor]);

  const markRead = useCallback(async (ids?: string[]) => {
    const unread = await api.markNotificationsRead(ids);
    const now = new Date().toISOString();
    setState((current) => ({
      ...current,
      unread,
      items: current.items.map((n) => (!n.readAt && (!ids || ids.includes(n.id)) ? { ...n, readAt: now } : n)),
    }));
  }, []);

  return { ...state, loadingMore, refresh, loadMore, markRead };
}

/** How many notifications are waiting, for the badge on Home. Quietly keeps the last count if a refresh fails. */
export function useUnreadNotifications() {
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    try {
      setCount(await api.notificationCount());
    } catch {
      // A stale badge is better than an error on Home.
    }
  }, []);
  useEffect(() => {
    let current = true;
    api.notificationCount().then(
      (next) => current && setCount(next),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);
  useLive(['notifications'], refresh);
  return { count, refresh };
}
