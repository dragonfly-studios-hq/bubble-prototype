import { toBubbleError, type AlbumCard, type Lore, type LoreCursor, type PastMerge, type Season } from '@bubble/shared';
import { useCallback, useRef, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

type State = { status: 'loading' | 'ready' | 'error'; items: Lore[]; seasons: Season[]; merges: PastMerge[]; albums: AlbumCard[]; next: LoreCursor | null; problem: string | null; code: string | null };

/** A bubble's Lore, its albums and its finished seasons. A failed refresh keeps what is shown. */
export function useLore(bubbleId: string) {
  const [state, setState] = useState<State>({ status: 'loading', items: [], seasons: [], merges: [], albums: [], next: null, problem: null, code: null });
  const loading = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const [page, seasons, merges, albums] = await Promise.all([api.listLore(bubbleId), api.listSeasons(bubbleId), api.listPastMerges(bubbleId), api.listAlbums(bubbleId)]);
      setState({ status: 'ready', items: page.items, seasons, merges, albums, next: page.nextCursor, problem: null, code: null });
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, status: current.status === 'ready' ? 'ready' : 'error', problem: failure.message, code: failure.code }));
    }
  }, [bubbleId]);
  useLive(['lore', 'events'], refresh, bubbleId);

  const { next } = state;
  const loadMore = useCallback(async () => {
    if (!next || loading.current) return;
    loading.current = true;
    try {
      const page = await api.listLore(bubbleId, { before: next });
      setState((current) => (current.next === next ? { ...current, items: [...current.items, ...page.items], next: page.nextCursor } : current));
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ ...current, problem: failure.message }));
    } finally {
      loading.current = false;
    }
  }, [bubbleId, next]);

  return { ...state, refresh, loadMore };
}
