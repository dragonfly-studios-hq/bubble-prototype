import { toBubbleError, type ChatMessage, type ReactionSummary } from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { withNewest, withOlder } from '@/messages/rules';
import { joinPages } from './rules';

type State = {
  status: 'loading' | 'ready' | 'error';
  /** Newest first. */
  messages: ChatMessage[];
  nextBefore: number | null;
  readSeq: number;
  /** The last thing said, threads included, so reading the chat clears its count. */
  newestSeq: number;
  problem: string | null;
  code: string | null;
};

const initial: State = { status: 'loading', messages: [], nextBefore: null, readSeq: 0, newestSeq: 0, problem: null, code: null };

/**
 * A bubble's group chat, newest message first. While `watching`, what arrives is marked as read. A failed refresh keeps
 * what is shown, and older pages are fetched only when the person scrolls back.
 */
export function useChat(bubbleId: string, watching: boolean) {
  const [state, setState] = useState<State>(initial);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const marked = useRef(0);
  const older = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const page = await api.getChat(bubbleId);
      setState((current) => {
        const joined = joinPages(current.messages, page.messages, page.nextBefore === null);
        return {
          status: 'ready',
          messages: joined.messages,
          nextBefore: joined.keptOlder ? current.nextBefore : page.nextBefore,
          readSeq: page.readSeq,
          newestSeq: page.newestSeq,
          problem: null,
          code: null,
        };
      });
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: failure.message, code: failure.code }));
    }
  }, [bubbleId]);

  useEffect(() => {
    marked.current = 0;
    setState(initial);
  }, [bubbleId]);
  useEffect(() => {
    if (watching) void refresh();
  }, [refresh, watching]);

  useLive(['chat', 'lore', 'events'], refresh, bubbleId);

  const loadOlder = useCallback(async () => {
    const before = state.nextBefore;
    if (before === null || older.current) return;
    older.current = true;
    setLoadingOlder(true);
    try {
      const page = await api.getChat(bubbleId, { before });
      setState((current) => ({ ...current, messages: withOlder(current.messages, page.messages), nextBefore: page.nextBefore }));
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      older.current = false;
      setLoadingOlder(false);
    }
  }, [state.nextBefore, bubbleId]);

  // Mark what is on screen as read, once per newest message.
  const { readSeq, newestSeq: newest } = state;
  useEffect(() => {
    if (!watching || newest <= readSeq || newest <= marked.current) return;
    marked.current = newest;
    api.markChatRead(bubbleId, newest).catch(() => {
      // Try again on the next message; a dot that lingers is better than an error here.
      marked.current = 0;
    });
  }, [watching, bubbleId, newest, readSeq]);

  const sent = useCallback((message: ChatMessage) => {
    marked.current = Math.max(marked.current, message.seq);
    setState((current) => ({ ...current, status: 'ready', messages: withNewest(current.messages, message).sort((a, b) => b.seq - a.seq), problem: null }));
  }, []);

  const setReactions = useCallback((id: string, reactions: ReactionSummary[]) => {
    setState((current) => ({ ...current, messages: current.messages.map((m) => (m.id === id ? { ...m, reactions } : m)) }));
  }, []);

  /** Shows a message as it is now, wherever it stands. */
  const replace = useCallback((message: ChatMessage) => {
    setState((current) => ({ ...current, messages: current.messages.map((m) => (m.id === message.id ? message : m)) }));
  }, []);

  const removed = useCallback((id: string) => {
    setState((current) => ({ ...current, messages: current.messages.filter((m) => m.id !== id) }));
  }, []);

  return { ...state, loadingOlder, refresh, loadOlder, sent, setReactions, replace, removed };
}
