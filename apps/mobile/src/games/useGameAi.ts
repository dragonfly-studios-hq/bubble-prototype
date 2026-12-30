import { useEffect, useState } from 'react';

import { gameQuestions } from '@/lib/supabase';

let known: boolean | null = null;

/** Whether AI-written questions are switched on. Anything uncertain counts as off, so nobody sees a button that can't work. */
export function useGameAiOn(enabled: boolean): boolean {
  const [on, setOn] = useState(known ?? false);
  useEffect(() => {
    if (!enabled || known !== null) return;
    let live = true;
    gameQuestions
      .isOn()
      .then((value) => {
        known = value;
        if (live) setOn(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled]);
  return on;
}
