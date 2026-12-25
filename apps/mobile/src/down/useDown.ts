import { toBubbleError, type Down } from '@bubble/shared';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';

import { deviceTimeZone } from '@/events/rules';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';

/** Whether you're down tonight in one bubble and, only if so, who else is. The bubble does without it when it can't be read. */
export function useDown(bubbleId: string) {
  // Kept with its bubble, so another one never shows it.
  const [state, setState] = useState<{ of: string; down: Down } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const down = await api.getDown(bubbleId);
      setState({ of: bubbleId, down });
    } catch {
      // Whatever was there stays.
    }
  }, [bubbleId]);
  useLive(['down', 'members'], refresh, bubbleId);

  const change = useCallback(
    async (on: boolean) => {
      try {
        const down = await api.setDown(bubbleId, on, deviceTimeZone());
        setState({ of: bubbleId, down });
      } catch (error) {
        Alert.alert('That didn’t work', toBubbleError(error).message);
      }
    },
    [bubbleId],
  );
  return { down: state?.of === bubbleId ? state.down : null, refresh, change };
}
