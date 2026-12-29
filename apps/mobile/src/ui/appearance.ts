import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { reloadAppAsync } from 'expo';
import { Appearance } from 'react-native';

import { darkKey, saveDark, type DarkKey } from '@/dark';

export type Mode = 'auto' | 'light' | 'dark';

export const MODES: { key: Mode; label: string }[] = [
  { key: 'auto', label: 'Automatic' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

const KEY = 'appearance';

async function savedMode(): Promise<Mode> {
  try {
    const saved = await SecureStore.getItemAsync(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'auto';
  } catch {
    return 'auto';
  }
}

/** Applies the choice made on this phone. Called once as the app opens. */
export async function applySavedMode() {
  const mode = await savedMode();
  if (mode !== 'auto') Appearance.setColorScheme(mode);
}

/** This phone's light or dark choice. Automatic follows the phone. */
export function useMode() {
  const [mode, setMode] = useState<Mode>('auto');
  useEffect(() => {
    let current = true;
    void savedMode().then((saved) => current && setMode(saved));
    return () => {
      current = false;
    };
  }, []);

  function choose(next: Mode) {
    setMode(next);
    Appearance.setColorScheme(next);
    // Failing to remember it only means choosing again next time.
    void SecureStore.setItemAsync(KEY, next).catch(() => undefined);
  }
  return { mode, choose };
}

/** Every screen is drawn in one dark color from the start, so the app opens again in the other. */
export async function chooseDark(next: DarkKey) {
  if (next === darkKey) return;
  await saveDark(next);
  await reloadAppAsync('dark color');
}
