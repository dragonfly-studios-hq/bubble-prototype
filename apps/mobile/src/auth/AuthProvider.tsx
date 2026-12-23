import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { createContext, use, useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';
import { forgetPush } from '@/notifications/push';

type AuthContextValue = {
  status: 'loading' | 'signedOut' | 'signedIn';
  session: Session | null;
  requestSignInLink(email: string): Promise<void>;
  signOut(): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<{ status: AuthContextValue['status']; session: Session | null }>({
    status: 'loading',
    session: null,
  });

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ status: session ? 'signedIn' : 'signedOut', session });
    });
    // Tokens refresh only while the app is in the foreground.
    const sync = (appState: string | null) =>
      appState === 'active' ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh();
    sync(AppState.currentState ?? null);
    const appState = AppState.addEventListener('change', sync);
    return () => {
      data.subscription.unsubscribe();
      appState.remove();
    };
  }, []);

  const requestSignInLink = useCallback(async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: Linking.createURL('auth/callback'), shouldCreateUser: true },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    // Stop alerts for this account on this phone while the session can still prove who it is.
    await forgetPush();
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
  }, []);

  const value = useMemo(() => ({ ...state, requestSignInLink, signOut }), [state, requestSignInLink, signOut]);
  return <AuthContext value={value}>{children}</AuthContext>;
}
