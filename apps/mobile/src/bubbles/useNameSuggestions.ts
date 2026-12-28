import { useEffect, useState } from 'react';

import { suggestNames } from './names';

// Long enough that names don't flicker between letters, short enough to feel like they come as you type.
const PAUSE_MS = 200;

/** Three name ideas for the description, refreshed as you type; `shuffle` asks for another set. */
export function useNameSuggestions(description: string) {
  const [round, setRound] = useState(0);
  const [ideas, setIdeas] = useState<string[]>([]);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      suggestNames(description, round)
        .then((names) => current && setIdeas(names))
        .catch(() => current && setIdeas([]));
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [description, round]);

  return { ideas: description.trim() ? ideas : [], shuffle: () => setRound((n) => n + 1) };
}
