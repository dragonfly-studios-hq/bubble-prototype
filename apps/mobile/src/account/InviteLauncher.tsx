import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAccount } from './AccountProvider';
import { freshInvitations } from './invitations';
import { seenInvitations } from './seen';

/**
 * Opens the invitation cards when the app opens, or comes back to the front, and there are invitations this person has not
 * been shown yet. An invitation that arrives while they are already using the app waits for the next time; it is on Home.
 */
export function InviteLauncher({ userId }: { userId: string }) {
  const router = useRouter();
  const { account, refresh } = useAccount();
  const [stored, setStored] = useState<ReadonlySet<string> | null>(null);
  // Offered during this run, so a card skipped a moment ago is not offered again before it is written down.
  const offered = useRef(new Set<string>());
  const armed = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let live = true;
    void seenInvitations(userId).then((ids) => live && setStored(ids));
    return () => {
      live = false;
    };
  }, [userId]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      armed.current = true;
      void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  useEffect(() => {
    if (!account || !stored || !armed.current) return;
    armed.current = false;
    const fresh = freshInvitations(account.invitations, new Set([...stored, ...offered.current]));
    if (fresh.length === 0) return;
    fresh.forEach((invitation) => offered.current.add(invitation.id));
    // After the screen underneath has settled, so the cards rise over Home and not over a screen being swapped out.
    timer.current = setTimeout(() => router.push({ pathname: '/invite-cards', params: { ids: fresh.map((invitation) => invitation.id).join(',') } }), 350);
  }, [account, stored, router]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return null;
}
