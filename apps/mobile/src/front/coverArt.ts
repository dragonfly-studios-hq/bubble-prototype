// Looks for the cover of what someone says they are reading, watching or listening to, once they stop typing.
import { useEffect, useState } from 'react';
import { coverArt } from '@/lib/supabase';
import type { Media } from './flavor';
import type { Art } from './Smart';

const PAUSE = 900;

export function useCoverArt(room: string, media: Media | undefined, query: string, on: boolean): Art[] {
  const words = query.trim();
  const key = on && media && words.length >= 3 ? `${media}:${words.toLowerCase()}` : '';
  const [found, setFound] = useState<{ key: string; art: Art[] }>({ key: '', art: [] });
  useEffect(() => {
    if (!key || !media) return;
    let live = true;
    const timer = setTimeout(() => {
      void coverArt.find({ bubbleId: room, query: words, kind: media }).then((reply) => live && setFound({ key, art: reply.available ? reply.covers : [] }));
    }, PAUSE);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, media, room, words]);
  return found.key === key ? found.art : [];
}
