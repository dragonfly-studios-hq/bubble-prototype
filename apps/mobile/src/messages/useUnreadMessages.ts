import { useCallback, useEffect, useState } from 'react';

import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';

/** How many direct messages are unread, for the Chats tab badge. Quietly keeps the last count if a refresh fails. */
export function useUnreadMessages() {
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    try {
      setCount((await api.getHome(1)).unreadMessages);
    } catch {
      // The badge is a hint; the Chats tab itself reports problems.
    }
  }, []);

  useEffect(() => {
    let live = true;
    api
      .getHome(1)
      .then((home) => live && setCount(home.unreadMessages))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useLive(['dm'], () => void refresh());
  return count;
}
