import type { Attachment } from '@bubble/shared';
import { useEffect, useState } from 'react';

import { api } from '@/lib/supabase';

/** The photos on a bubble's cards. Fetched again whenever `after` changes; a failure keeps what is shown. */
export function useUpdatePhotos(bubbleId: string, after: unknown): Attachment[] {
  const [photos, setPhotos] = useState<Attachment[]>([]);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const found = await api.listUpdatePhotos(bubbleId);
        if (live) setPhotos(found);
      } catch {
        // The albums below say what went wrong when the bubble can't be read.
      }
    })();
    return () => {
      live = false;
    };
  }, [bubbleId, after]);
  return photos;
}
