import type { Game } from '@bubble/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { api } from '@/lib/supabase';
import { localDay } from './rules';

/** A bubble's games, or none when they can't be loaded: a missing card is never worth an error on the front page. */
export function useGames(bubbleId: string, enabled = true) {
  const [games, setGames] = useState<Game[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let live = true;
      api.listGames(bubbleId, localDay()).then((next) => live && setGames(next), () => {});
      return () => {
        live = false;
      };
    }, [bubbleId, enabled]),
  );
  return games;
}
