import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { markTourSeen, tourSeen } from '@/account/seen';

type TourValue = { state: 'checking' | 'pending' | 'done'; finish(): void };

const TourContext = createContext<TourValue | null>(null);

export function useTour() {
  const value = use(TourContext);
  if (!value) throw new Error('useTour must be used inside TourProvider.');
  return value;
}

/** Whether this person has been through the welcome pages on this phone. They are shown once. */
export function TourProvider({ userId, children }: PropsWithChildren<{ userId: string }>) {
  const [state, setState] = useState<TourValue['state']>('checking');

  useEffect(() => {
    let live = true;
    void tourSeen(userId).then((seen) => live && setState(seen ? 'done' : 'pending'));
    return () => {
      live = false;
    };
  }, [userId]);

  const finish = useCallback(() => {
    setState('done');
    void markTourSeen(userId);
  }, [userId]);

  const value = useMemo(() => ({ state, finish }), [state, finish]);
  return <TourContext value={value}>{children}</TourContext>;
}
