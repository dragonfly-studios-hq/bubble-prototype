import { schemas, type LiveScope, type LiveSignal } from '@bubble/shared';
import { createContext, use, useEffect, useMemo, useRef, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';
import { ALL_SCOPES, COALESCE_MS, parseSignal, wants } from './rules';

type Listener = (signal: LiveSignal) => void;
type LiveValue = { subscribe(listener: Listener): () => void };

const LiveContext = createContext<LiveValue | null>(null);

/**
 * Listens on this person's private channel. Signals say what changed, never what it contains, so every screen
 * refetches under its own access. After a reconnect or coming back to the foreground, every scope is reported as
 * changed, because signals sent while offline are lost.
 */
export function LiveProvider({ userId, children }: PropsWithChildren<{ userId: string }>) {
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    const emit: Listener = (signal) => listeners.current.forEach((listener) => listener(signal));
    const resync = () => ALL_SCOPES.forEach((scope) => emit({ scope }));
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let first = true;

    // Private channels check the person's token, so make sure the socket has the current one before joining.
    void supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel = supabase
        .channel(schemas.userChannel(userId), { config: { private: true } })
        .on('broadcast', { event: 'refresh' }, (message) => {
          const signal = parseSignal(message.payload);
          if (signal) emit(signal);
        })
        .subscribe((status) => {
          if (status !== 'SUBSCRIBED') return;
          if (!first) resync();
          first = false;
        });
    });

    const appState = AppState.addEventListener('change', (state) => state === 'active' && resync());
    return () => {
      cancelled = true;
      appState.remove();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId]);

  const value = useMemo<LiveValue>(
    () => ({
      subscribe(listener) {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [],
  );
  return <LiveContext value={value}>{children}</LiveContext>;
}

/**
 * Calls `onChange` shortly after a signal for one of `scopes` arrives (about this bubble, if given). Does
 * nothing outside a LiveProvider, so screens still work with pull-to-refresh alone.
 */
export function useLive(scopes: readonly LiveScope[], onChange: () => void, bubbleId?: string) {
  const live = use(LiveContext);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  const key = scopes.join(',');

  useEffect(() => {
    if (!live) return;
    const wanted = key.split(',') as LiveScope[];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = live.subscribe((signal) => {
      if (!wants(signal, wanted, bubbleId)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        latest.current();
      }, COALESCE_MS);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [live, key, bubbleId]);
}
