import type { Account } from '@bubble/shared';
import { toBubbleError } from '@bubble/shared';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import { pendingInvite } from '@/auth/invite';
import { api } from '@/lib/supabase';

type AccountContextValue = {
  status: 'loading' | 'ready' | 'error';
  account: Account | null;
  // Invitation link opened on this phone and not yet accepted, declined or dismissed.
  linkToken: string | null;
  problem: string | null;
  refresh(): Promise<void>;
  dismissLink(): Promise<void>;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function useAccount() {
  const value = use(AccountContext);
  if (!value) throw new Error('useAccount must be used inside AccountProvider.');
  return value;
}

// Opening a link claims it, which makes it this person's invitation and unusable by anyone else.
async function fetchAccount() {
  let linkToken = await pendingInvite.get();
  if (linkToken) {
    try {
      await api.claimInviteLink(linkToken);
    } catch (error) {
      const { code } = toBubbleError(error);
      if (code === 'already_member') {
        await pendingInvite.clear();
        linkToken = null;
      } else if (code !== 'invitation_unavailable') {
        throw error;
      }
    }
  }
  const account = await api.getAccount(linkToken ?? undefined);
  return { account, linkToken };
}

// Loads once the person is signed in. A failed refresh keeps the last account so screens don't blank out.
export function AccountProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<Pick<AccountContextValue, 'status' | 'account' | 'linkToken' | 'problem'>>({
    status: 'loading',
    account: null,
    linkToken: null,
    problem: null,
  });

  const load = useCallback(async () => {
    try {
      const { account, linkToken } = await fetchAccount();
      setState({ status: 'ready', account, linkToken, problem: null });
    } catch (error) {
      setState((current) => ({ ...current, status: current.account ? 'ready' : 'error', problem: toBubbleError(error).message }));
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetchAccount().then(
      ({ account, linkToken }) => live && setState({ status: 'ready', account, linkToken, problem: null }),
      (error) => live && setState({ status: 'error', account: null, linkToken: null, problem: toBubbleError(error).message }),
    );
    return () => {
      live = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    setState((current) => ({ ...current, status: current.account ? 'ready' : 'loading', problem: null }));
    await load();
  }, [load]);

  const dismissLink = useCallback(async () => {
    await pendingInvite.clear();
    setState((current) => ({ ...current, linkToken: null }));
  }, []);

  const value = useMemo(() => ({ ...state, refresh, dismissLink }), [state, refresh, dismissLink]);
  return <AccountContext value={value}>{children}</AccountContext>;
}
