import { toBubbleError, type EventCursor, type EventSummary, type RsvpResponse } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

const MAX_PAGE = 50;

type State = {
  status: 'loading' | 'ready' | 'error';
  items: EventSummary[];
  total: number;
  cursor: EventCursor | null;
  problem: string | null;
  loadingMore: boolean;
  answering: string | null;
};

/**
 * Upcoming plans across every bubble, soonest first. `pageSize` is how many load at a time; the Home widget
 * asks for 5 and uses `total` to say there are more. A failed refresh keeps what is already shown.
 */
export function useUpcomingPlans(pageSize: number) {
  const [state, setState] = useState<State>({ status: 'loading', items: [], total: 0, cursor: null, problem: null, loadingMore: false, answering: null });
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const size = Math.min(MAX_PAGE, Math.max(pageSize, latest.current.items.length));
      const page = await api.listUpcomingPlans({ limit: size });
      setState((current) => ({ ...current, status: 'ready', items: page.items, total: page.total, cursor: page.nextCursor, problem: null }));
    } catch (error) {
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: toBubbleError(error).message }));
    }
  }, [pageSize]);

  useLive(['events', 'members'], refresh);

  const loadMore = useCallback(async () => {
    const { cursor, status } = latest.current;
    if (status !== 'ready' || !cursor || busy.current) return;
    busy.current = true;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await api.listUpcomingPlans({ after: cursor, limit: pageSize });
      setState((current) => {
        const seen = new Set(current.items.map((e) => e.id));
        return { ...current, items: [...current.items, ...page.items.filter((e) => !seen.has(e.id))], total: page.total, cursor: page.nextCursor, problem: null };
      });
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      busy.current = false;
      setState((current) => ({ ...current, loadingMore: false }));
    }
  }, [pageSize]);

  /** Answers a plan; answering the same way again clears the answer. */
  const respond = useCallback(async (event: EventSummary, response: RsvpResponse) => {
    setState((current) => ({ ...current, answering: event.id, problem: null }));
    try {
      const saved = await api.setRsvp(event.id, response === event.myResponse ? null : response);
      setState((current) => ({
        ...current,
        items: current.items.map((e) => (e.id === saved.id ? { ...e, myResponse: saved.myResponse, counts: saved.counts } : e)),
      }));
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
      void refresh();
    } finally {
      setState((current) => ({ ...current, answering: null }));
    }
  }, [refresh]);

  return { ...state, hasMore: state.cursor !== null, refresh, loadMore, respond };
}
