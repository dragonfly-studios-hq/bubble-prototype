// What the posting screen offers for the words so far. The AI reads them once the person pauses.
import { useEffect, useRef, useState } from 'react';
import type { schemas } from '@bubble/shared';
import { postReader } from '@/lib/supabase';
import { listFor, read, type Offer, type Spot } from './read';

const PAUSE = 450;
/** Too short to mean anything yet. */
const LEAST = 6;
export type Reading = { offers: Offer[]; spot: Spot | null; list: string; names: string[] };
const NOTHING: Reading = { offers: [], spot: null, list: '', names: [] };

/** The AI's answer as offers, never more than two. */
export function toReading(answer: schemas.PostReading | null, text: string): Reading {
  if (!answer) return NOTHING;
  const { thing, list, names, ask, plan } = answer;
  const at = thing ? text.indexOf(thing.said) : -1;
  const spot = thing && at >= 0 ? { name: thing.name, said: thing.said, at } : null;
  if (plan) return { ...NOTHING, offers: ['plan'] };
  return { offers: [...(ask ? ['ask' as const] : []), ...(spot ? ['rate' as const] : [])], spot, list: spot ? list : '', names: spot ? names : [] };
}

/** The word rules, only for a server with no AI key yet. They go once there is one. */
function byRule(text: string, items: { title: string }[], lists: string[], people: string[]): Reading {
  return { ...read(text, items, people), ...listFor(text, lists) };
}

export function useReading(text: string, items: { title: string }[], lists: string[], people: string[]): Reading {
  const [reading, setReading] = useState(NOTHING);
  // The newest of these, without starting over each time the bubble refreshes.
  const around = useRef({ items, lists, people });
  useEffect(() => {
    around.current = { items, lists, people };
  });
  const words = text.trim();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      if (words.length < LEAST) return setReading(NOTHING);
      const { items, lists, people } = around.current;
      postReader.read({ text, lists, things: items.map((item) => item.title), people }).then(
        (reply) => live && setReading(reply.available ? toReading(reply.reading, text) : byRule(text, items, lists, people)),
        // Offline or slow: no offers, and the buttons at the bottom still do everything.
        () => live && setReading(NOTHING),
      );
    }, PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, words]);
  return reading;
}
