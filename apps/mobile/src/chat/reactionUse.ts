import { useCallback, useEffect, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';

import { REACTIONS } from '@/feed/rules';
import { isWordKey, WORDS } from './words';

/** How many times this phone's owner has reacted with each reaction, by key. */
export type Use = Record<string, number>;

export const QUICK_EMOJI = 5;
export const QUICK_WORDS = 3;
const KEEP = 30;
const STORE = 'reaction-use';

const DEFAULT_EMOJI: string[] = ['like', 'love', 'laugh', 'wow', 'celebrate'];

/** One more use of a reaction. Only the most used ones are kept, so what is saved stays small. */
export function bump(use: Use, key: string): Use {
  const next = { ...use, [key]: (use[key] ?? 0) + 1 };
  const kept = Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, KEEP);
  return Object.fromEntries(kept);
}

/** The reactions to list first: the most used, then the usual ones for whatever is left over. */
export function mostUsed(use: Use, fallback: string[], count: number, only: (key: string) => boolean): string[] {
  const used = Object.entries(use)
    .filter(([key, n]) => n > 0 && only(key))
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key);
  return [...new Set([...used, ...fallback])].slice(0, count);
}

const isWord = (key: string) => isWordKey(key);
const isEmoji = (key: string) => !isWordKey(key);

export const quickEmoji = (use: Use) => mostUsed(use, DEFAULT_EMOJI, QUICK_EMOJI, isEmoji);
export const quickWords = (use: Use) => mostUsed(use, WORDS.map((w) => w.key), QUICK_WORDS, isWord);
/** Every word, the most used first. */
export const sortedWords = (use: Use) => mostUsed(use, WORDS.map((w) => w.key), WORDS.length, isWord);
/** What the emoji sheet lists under "Most used": what was used, then the six usual ones. */
export const recentEmoji = (use: Use) => mostUsed(use, REACTIONS.map((r) => r.key), 16, isEmoji);

async function load(): Promise<Use> {
  try {
    const saved: unknown = JSON.parse((await SecureStore.getItemAsync(STORE)) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, n]) => typeof n === 'number' && n > 0));
  } catch {
    return {};
  }
}

async function save(use: Use) {
  try {
    await SecureStore.setItemAsync(STORE, JSON.stringify(use));
  } catch {
    // Losing the count only means the shortcuts start over.
  }
}

/** What this phone's owner reacts with most, kept on the phone. Starts with the usual ones. */
export function useReactionUse() {
  const [use, setUse] = useState<Use>({});
  const latest = useRef<Use>({});
  useEffect(() => {
    let current = true;
    void load().then((saved) => {
      if (!current) return;
      latest.current = saved;
      setUse(saved);
    });
    return () => {
      current = false;
    };
  }, []);
  const record = useCallback((key: string) => {
    const next = bump(latest.current, key);
    latest.current = next;
    setUse(next);
    void save(next);
  }, []);
  return { use, record };
}
