import type { TitleLink } from '@bubble/shared';
import { useEffect, useMemo, useState } from 'react';

import { books, places } from '@/lib/supabase';

import { findTrigger, verbSuggestions, type Suggestion, type Trigger } from './typeahead';

// Long enough that a book or place is looked up once the member pauses, not on every key.
const PAUSE_MS = 700;

// Search services also return loose matches. A suggestion has to contain what was typed (or be what was typed, followed
// by more of the sentence), or it is noise.
const relevant = (query: string, name: string, extra = '') => {
  const q = query.toLowerCase();
  const n = name.toLowerCase();
  return `${n} ${extra.toLowerCase()}`.includes(q) || q.includes(n);
};

/**
 * Suggestions for the end of the title: verbs straight away, books and places once the member pauses. A lookup that
 * fails just shows nothing, since typing the words by hand always works.
 */
export function useTitleSuggestions(title: string, links: TitleLink[], enabled: boolean): { trigger: Trigger | null; suggestions: Suggestion[] } {
  const trigger = useMemo(() => (enabled ? findTrigger(title, links) : null), [enabled, title, links]);
  const kind = trigger?.kind;
  const query = trigger && trigger.kind !== 'verb' ? trigger.query : null;
  const searchKey = kind && kind !== 'verb' && query ? `${kind}:${query.toLowerCase()}` : null;
  const [found, setFound] = useState<{ key: string; items: Suggestion[] } | null>(null);

  useEffect(() => {
    if (!searchKey || !query) return;
    let live = true;
    const timer = setTimeout(async () => {
      let items: Suggestion[] = [];
      try {
        if (kind === 'book') {
          items = (await books.searchBooks(query))
            .filter((book) => relevant(query, book.title, book.author))
            .map((book) => ({
              key: book.url,
              label: book.title,
              detail: book.author || undefined,
              text: book.title,
              link: { kind: 'book', text: book.title, url: book.url },
            }));
        } else {
          items = (await places.searchPlaces(query))
            .filter((place) => relevant(query, place.name, place.label))
            .slice(0, 4)
            .map((place) => ({
              key: `${place.lat},${place.lng},${place.label}`,
              label: place.name,
              detail: place.address || undefined,
              text: place.name,
              link: { kind: 'place', text: place.name, lat: place.lat, lng: place.lng },
            }));
        }
      } catch {
        items = [];
      }
      if (live) setFound({ key: searchKey, items });
    }, PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [searchKey, query, kind]);

  const suggestions = !trigger ? [] : trigger.kind === 'verb' ? verbSuggestions(trigger) : found?.key === searchKey ? found.items : [];
  return { trigger, suggestions };
}
