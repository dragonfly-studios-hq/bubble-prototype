import type { PlanCover } from '@bubble/shared';
import { useCallback, useRef, useState } from 'react';

import { planAssist } from '@/lib/supabase';

export type CoverStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'failed';

/** Description text below this is too little to make a picture from. */
export const MIN_COVER_TEXT = 8;

/**
 * The generated cover choices for a plan being written. They live outside the sheet so closing and reopening it
 * doesn't pay for new ones; `make` replaces them. 'unavailable' means the service isn't set up, which isn't an error.
 */
export function useCovers(bubbleId: string) {
  const [options, setOptions] = useState<PlanCover[]>([]);
  const [status, setStatus] = useState<CoverStatus>('idle');
  const latest = useRef(0);

  const make = useCallback(
    (title: string, description: string) => {
      const attempt = ++latest.current;
      setStatus('loading');
      planAssist
        .makeCovers(bubbleId, title, description)
        .then((covers) => {
          if (attempt !== latest.current) return;
          setOptions(covers ?? []);
          setStatus(covers ? 'ready' : 'unavailable');
        })
        .catch(() => {
          if (attempt === latest.current) setStatus('failed');
        });
    },
    [bubbleId],
  );

  return { options, status, make };
}
