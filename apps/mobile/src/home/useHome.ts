import { toBubbleError, type Home, type PinnedBubble } from '@bubble/shared';
import { useCallback, useState } from 'react';

import { api } from '@/lib/supabase';

type State = { status: 'loading' | 'ready' | 'error'; home: Home | null; problem: string | null };

const SECTION_LIMIT = 5;

/** The Home read. A failed refresh keeps what is already on screen. */
export function useHome() {
  const [state, setState] = useState<State>({ status: 'loading', home: null, problem: null });

  const refresh = useCallback(async () => {
    try {
      const home = await api.getHome(SECTION_LIMIT);
      setState({ status: 'ready', home, problem: null });
    } catch (error) {
      const failure = toBubbleError(error);
      setState((current) => ({ status: current.home ? 'ready' : 'error', home: current.home, problem: failure.message }));
    }
  }, []);

  const setPins = useCallback((pins: PinnedBubble[]) => {
    setState((current) => (current.home ? { ...current, home: { ...current.home, pins } } : current));
  }, []);

  return { ...state, refresh, setPins };
}
