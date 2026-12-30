// What the posting screen offers for the words so far. The AI reads along while the person types.
import { useEffect, useRef, useState } from 'react';
import type { schemas } from '@bubble/shared';
import { postReader } from '@/lib/supabase';
import type { Offer, Spot } from './read';

const PAUSE = 350;
/** Too short to mean anything yet. */
const LEAST = 6;
export type Reading = { offers: Offer[]; spot: Spot | null; /** What they had but did not name, such as "movie". */ unnamed: string; list: string; names: string[]; /** Members it names. Only the careful read says, since "in May" is not May. */ people: { said: string; name: string }[] };
const NOTHING: Reading = { offers: [], spot: null, unnamed: '', list: '', names: [], people: [] };

/** The AI's answer as offers, never more than two. */
export function toReading(answer: schemas.PostReading | null, text: string): Reading {
  if (!answer) return NOTHING;
  const { thing, unnamed, list, names, ask, plan, people } = answer;
  const at = thing ? text.indexOf(thing.said) : -1;
  const spot = thing && at >= 0 ? { name: thing.name, said: thing.said, at } : null;
  const rates = !!spot || !!unnamed;
  if (plan) return { ...NOTHING, offers: ['plan'], people };
  return { offers: [...(ask ? ['ask' as const] : []), ...(rates ? ['rate' as const] : [])], spot, unnamed: spot ? '' : unnamed, list: rates ? list : '', names: rates ? names : [], people };
}

/** What still holds for these words: a rating goes as soon as the name it came from does. */
function still(reading: Reading, text: string): Reading {
  if (!reading.spot || text.includes(reading.spot.said)) return reading;
  return { ...NOTHING, offers: reading.offers.filter((offer) => offer !== 'rate'), people: reading.people };
}

/** A quick read on top of what is showing. It never takes a rating away. */
function adding(before: Reading, next: Reading, text: string): Reading {
  const kept = still(before, text);
  if (next.offers.includes('rate') || next.offers.includes('plan') || !kept.offers.includes('rate')) return { ...next, people: before.people };
  return { ...kept, offers: [...new Set([...next.offers, ...kept.offers])] };
}

/**
 * Reads along while someone types: quick reads as each word lands, two at a time at most, so an offer shows up mid-sentence.
 * When they pause, a careful read has the last word. Quick reads only ever add; only the careful one takes away.
 */
export function useReading(text: string, items: { title: string }[], lists: string[], people: string[], onRead: (reading: Reading, text: string) => void): Reading {
  const [reading, setReading] = useState(NOTHING);
  // The newest of these, without starting over each time the bubble refreshes.
  const now = useRef({ text, items, lists, people, onRead });
  useEffect(() => {
    now.current = { text, items, lists, people, onRead };
  });
  const busy = useRef(0);
  /** How much of the post the newest answer had seen, since two reads can finish out of order. */
  const seen = useRef(0);
  /** What was read last, so the same words are not read twice, and which careful read is the newest. */
  const last = useRef('');
  const settled = useRef('');
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  useEffect(() => {
    const ask = (words: string, how: { typing: boolean; quick: boolean }) => {
      const { items, lists, people } = now.current;
      return postReader.read({ text: words, lists, things: items.map((item) => item.title), people, ...how }).then((reply) => (reply.available ? toReading(reply.reading, words) : NOTHING));
    };
    const show = (next: Reading, words: string) => {
      setReading(next);
      now.current.onRead(next, words);
    };
    /** Too late when they went back and changed it, or when a careful read has seen more. */
    const add = (next: Reading, words: string) => {
      const { text, onRead } = now.current;
      if (!here.current || next.offers.length === 0 || !text.startsWith(words) || settled.current === text || words.length < seen.current) return;
      seen.current = words.length;
      setReading((before) => adding(before, next, words));
      if (next.offers.includes('rate')) onRead(next, words);
    };
    /** Only what they have finished typing: "at din tai f" is read as "at din tai". */
    const whole = (all: string) => all.slice(0, all.search(/\S*$/)).trimEnd();
    const along = () => {
      const words = whole(now.current.text);
      if (busy.current > 1 || words.trim().length < LEAST || words === last.current) return;
      busy.current += 1;
      last.current = words;
      ask(words, { typing: true, quick: true })
        .then((next) => add(next, words), () => undefined)
        .finally(() => {
          busy.current -= 1;
          if (here.current) along();
        });
    };

    if (text.trim().length < LEAST) {
      last.current = '';
      seen.current = 0;
      const timer = setTimeout(() => show(NOTHING, text), 0);
      return () => clearTimeout(timer);
    }
    along();
    let live = true;
    const timer = setTimeout(() => {
      // The last word is only finished now, and it is often the name.
      if (last.current !== text.trimEnd()) ask(text, { typing: false, quick: true }).then((next) => add(next, text), () => undefined);
      ask(text, { typing: false, quick: false }).then(
        (next) => {
          if (!live) return;
          settled.current = text;
          seen.current = 0;
          show(next, text);
        },
        // Offline or slow: whatever is showing stays, and the buttons at the bottom do everything.
        () => undefined,
      );
    }, PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);
  return text.trim().length < LEAST ? NOTHING : still(reading, text);
}
