// What the posting screen offers for the words so far. The AI reads them once the person pauses.
import { useEffect, useRef, useState } from 'react';
import type { schemas } from '@bubble/shared';
import { postReader } from '@/lib/supabase';
import type { Offer, Spot } from './read';

const PAUSE = 450;
/** Too short to mean anything yet. */
const LEAST = 6;
export type Reading = { offers: Offer[]; spot: Spot | null; /** What they had but did not name, such as "movie". */ unnamed: string; list: string; names: string[] };
const NOTHING: Reading = { offers: [], spot: null, unnamed: '', list: '', names: [] };

/** The AI's answer as offers, never more than two. */
export function toReading(answer: schemas.PostReading | null, text: string): Reading {
  if (!answer) return NOTHING;
  const { thing, unnamed, list, names, ask, plan } = answer;
  const at = thing ? text.indexOf(thing.said) : -1;
  const spot = thing && at >= 0 ? { name: thing.name, said: thing.said, at } : null;
  const rates = !!spot || !!unnamed;
  if (plan) return { ...NOTHING, offers: ['plan'] };
  return { offers: [...(ask ? ['ask' as const] : []), ...(rates ? ['rate' as const] : [])], spot, unnamed: spot ? '' : unnamed, list: rates ? list : '', names: rates ? names : [] };
}

export function useReading(text: string, items: { title: string }[], lists: string[], people: string[], onRead: (reading: Reading, text: string) => void): Reading {
  const [reading, setReading] = useState(NOTHING);
  // The newest of these, without starting over each time the bubble refreshes.
  const around = useRef({ items, lists, people, onRead });
  useEffect(() => {
    around.current = { items, lists, people, onRead };
  });
  const words = text.trim();
  useEffect(() => {
    let live = true;
    const done = (next: Reading) => {
      if (!live) return;
      setReading(next);
      around.current.onRead(next, text);
    };
    const timer = setTimeout(() => {
      if (words.length < LEAST) return done(NOTHING);
      const { items, lists, people } = around.current;
      postReader.read({ text, lists, things: items.map((item) => item.title), people }).then(
        (reply) => done(reply.available ? toReading(reply.reading, text) : NOTHING),
        // Offline or slow: no offers, and the buttons at the bottom still do everything.
        () => live && setReading(NOTHING),
      );
    }, words.length < LEAST ? 0 : PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text, words]);
  return words.length < LEAST ? NOTHING : reading;
}
