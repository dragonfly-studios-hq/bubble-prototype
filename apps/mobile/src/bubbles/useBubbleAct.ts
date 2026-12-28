import { useAccount } from '@/account/AccountProvider';
import type { Act } from '@/bubbles/InvitePanels';
import { useAction } from '@/ui/useAction';

// Errors that mean the screen is showing out-of-date data.
const STALE = new Set(['forbidden', 'not_found', 'not_member', 'last_admin', 'admin_limit', 'host_limit']);

/** Runs a change to a bubble, then reads the account again so every screen shows it. */
export function useBubbleAct() {
  const { refresh } = useAccount();
  const action = useAction();
  const act: Act = (work) =>
    action.run(
      async () => {
        await work();
        await refresh();
      },
      (error) => {
        if (STALE.has(error.code)) void refresh();
      },
    );
  return { act, busy: action.busy, problem: action.problem };
}
