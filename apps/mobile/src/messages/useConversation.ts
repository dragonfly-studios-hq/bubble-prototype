import { toBubbleError, type DmMessage, type DmThread, type SentDm } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { newestSeq, withNewest, withOlder, withRefreshed } from './rules';

type State = {
  status: 'loading' | 'ready' | 'gone' | 'error';
  thread: DmThread | null;
  /** Newest first. */
  messages: DmMessage[];
  nextBefore: number | null;
  problem: string | null;
};

const initial: State = { status: 'loading', thread: null, messages: [], nextBefore: null, problem: null };

/**
 * One conversation, newest message first. Opening it marks what is on screen as read. A failed refresh keeps what
 * is already shown, and older pages are fetched only when the person scrolls back.
 */
export function useConversation(userId: string) {
  const [state, setState] = useState<State>(initial);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const marked = useRef(0);
  const older = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const page = await api.getDm(userId);
      setState((current) => {
        const extended = current.messages.length > page.messages.length;
        return {
          status: 'ready',
          thread: page.thread,
          messages: withRefreshed(current.messages, page.messages),
          nextBefore: extended ? current.nextBefore : page.nextBefore,
          problem: null,
        };
      });
    } catch (error) {
      const failure = toBubbleError(error);
      if (failure.code === 'not_found') {
        setState({ ...initial, status: 'gone', problem: failure.message });
        return;
      }
      setState((current) => ({ ...current, status: current.thread ? 'ready' : 'error', problem: failure.message }));
    }
  }, [userId]);

  useEffect(() => {
    marked.current = 0;
    setState(initial);
    void refresh();
  }, [refresh]);

  useLive(['dm'], refresh);

  const loadOlder = useCallback(async () => {
    const before = state.nextBefore;
    if (before === null || older.current) return;
    older.current = true;
    setLoadingOlder(true);
    try {
      const page = await api.getDm(userId, { before });
      setState((current) => ({ ...current, messages: withOlder(current.messages, page.messages), nextBefore: page.nextBefore }));
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      older.current = false;
      setLoadingOlder(false);
    }
  }, [state.nextBefore, userId]);

  // Mark what is on screen as read, once per newest message.
  const threadId = state.thread?.id ?? null;
  const readSeq = state.thread?.readSeq ?? 0;
  const newest = newestSeq(state.messages);
  useEffect(() => {
    if (!threadId || newest === null || newest <= readSeq || newest <= marked.current) return;
    marked.current = newest;
    api
      .markRead(threadId, newest)
      .then((result) => setState((current) => (current.thread?.id === threadId ? { ...current, thread: result.thread } : current)))
      .catch(() => {
        // Try again on the next refresh; an unread badge that lingers is better than an error here.
        marked.current = 0;
      });
  }, [threadId, newest, readSeq]);

  const sent = useCallback((result: SentDm) => {
    marked.current = Math.max(marked.current, result.message.seq);
    setState((current) => ({
      ...current,
      status: 'ready',
      thread: result.thread,
      messages: withNewest(current.messages, result.message),
      problem: null,
    }));
  }, []);

  const setThread = useCallback((thread: DmThread) => setState((current) => ({ ...current, thread })), []);

  return { ...state, loadingOlder, refresh, loadOlder, sent, setThread };
}
