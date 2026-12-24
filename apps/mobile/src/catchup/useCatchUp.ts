import {
  toBubbleError,
  type CatchUpCursor,
  type CatchUpItem,
  type EventSummary,
  type ReactionKey,
  type ReactionSummary,
  type RsvpResponse,
} from '@bubble/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

const MAX_PAGE = 50;

type State = {
  status: 'loading' | 'ready' | 'error';
  items: CatchUpItem[];
  cursor: CatchUpCursor | null;
  problem: string | null;
  loadingMore: boolean;
  /** The post, message or event a reaction or answer is being saved on. */
  working: string | null;
};

/** What a reaction goes on: one copy of a post, or one private message. */
export type ReactionTarget = { postId: string } | { messageId: string };

/**
 * The Home feed: everything across your bubbles and conversations, newest first. `pageSize` is how many load at a
 * time. A failed refresh keeps what is already shown. Reactions, replies and answers update the card in place, so
 * the feed does not jump while someone is reading it.
 */
export function useCatchUp(pageSize: number) {
  const [state, setState] = useState<State>({ status: 'loading', items: [], cursor: null, problem: null, loadingMore: false, working: null });
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const size = Math.min(MAX_PAGE, Math.max(pageSize, latest.current.items.length));
      const page = await api.listCatchUp({ limit: size });
      setState((current) => ({ ...current, status: 'ready', items: page.items, cursor: page.nextCursor, problem: null }));
    } catch (error) {
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: toBubbleError(error).message }));
    }
  }, [pageSize]);

  useLive(['feed', 'events', 'members', 'dm'], refresh);

  const loadMore = useCallback(async () => {
    const { cursor, status } = latest.current;
    if (status !== 'ready' || !cursor || busy.current) return;
    busy.current = true;
    setState((current) => ({ ...current, loadingMore: true }));
    try {
      const page = await api.listCatchUp({ before: cursor, limit: pageSize });
      setState((current) => {
        const seen = new Set(current.items.map((i) => `${i.kind}-${i.id}`));
        return { ...current, items: [...current.items, ...page.items.filter((i) => !seen.has(`${i.kind}-${i.id}`))], cursor: page.nextCursor, problem: null };
      });
    } catch (error) {
      setState((current) => ({ ...current, problem: toBubbleError(error).message }));
    } finally {
      busy.current = false;
      setState((current) => ({ ...current, loadingMore: false }));
    }
  }, [pageSize]);

  const setReactions = useCallback((target: ReactionTarget, reactions: ReactionSummary[]) => {
    setState((current) => ({
      ...current,
      items: current.items.map((item) => {
        if (item.kind === 'post' && 'postId' in target) {
          return { ...item, copies: item.copies.map((copy) => (copy.post.id === target.postId ? { ...copy, post: { ...copy.post, reactions } } : copy)) };
        }
        if (item.kind === 'dm' && 'messageId' in target && item.message.id === target.messageId) return { ...item, message: { ...item.message, reactions } };
        return item;
      }),
    }));
  }, []);

  /** Sets or clears a reaction on one copy of a post or on a message. */
  const react = useCallback(
    async (target: ReactionTarget, key: ReactionKey, on: boolean) => {
      const id = 'postId' in target ? target.postId : target.messageId;
      setState((current) => ({ ...current, working: id, problem: null }));
      try {
        setReactions(target, await api.setReaction(target, key, on));
      } catch (error) {
        setState((current) => ({ ...current, problem: toBubbleError(error).message }));
        void refresh();
      } finally {
        setState((current) => ({ ...current, working: null }));
      }
    },
    [refresh, setReactions],
  );

  /** A reply was added to one copy of a post. */
  const countReply = useCallback((postId: string) => {
    setState((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.kind === 'post'
          ? { ...item, copies: item.copies.map((copy) => (copy.post.id === postId ? { ...copy, post: { ...copy.post, replyCount: copy.post.replyCount + 1 } } : copy)) }
          : item,
      ),
    }));
  }, []);

  /** Answers a plan; answering the same way again clears the answer. */
  const respond = useCallback(
    async (event: EventSummary, response: RsvpResponse) => {
      setState((current) => ({ ...current, working: event.id, problem: null }));
      try {
        const saved = await api.setRsvp(event.id, response === event.myResponse ? null : response);
        setState((current) => ({
          ...current,
          items: current.items.map((item) =>
            item.kind === 'event' && item.event.id === saved.id ? { ...item, event: { ...item.event, myResponse: saved.myResponse, counts: saved.counts } } : item,
          ),
        }));
      } catch (error) {
        setState((current) => ({ ...current, problem: toBubbleError(error).message }));
        void refresh();
      } finally {
        setState((current) => ({ ...current, working: null }));
      }
    },
    [refresh],
  );

  return { ...state, hasMore: state.cursor !== null, refresh, loadMore, react, respond, countReply };
}
