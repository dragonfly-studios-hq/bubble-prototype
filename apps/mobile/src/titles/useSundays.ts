import type { Sunday } from '@bubble/shared';
import { useCallback, useState } from 'react';

import { deviceTimeZone } from '@/events/rules';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';

/** Sunday's results you haven't opened. Home does without them when they can't be read. */
export function useSundays() {
  const [sundays, setSundays] = useState<Sunday[]>([]);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setSundays(await api.listSundays(deviceTimeZone()));
    } catch {
      // Whatever was there stays.
    } finally {
      setReady(true);
    }
  }, []);
  useLive(['titles'], refresh);
  return { sundays, ready, refresh };
}
