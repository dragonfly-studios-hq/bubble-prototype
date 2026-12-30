import { useEffect, useState } from 'react';

import { cachedUrls, signedUrls } from '@/media/useSignedUrls';

let waiting: { path: string; done(url: string | null): void }[] = [];

/** Asks for links together, so a page full of pictures is one question to the server. */
function linkTo(path: string): Promise<string | null> {
  return new Promise((done) => {
    waiting.push({ path, done });
    if (waiting.length > 1) return;
    setTimeout(() => {
      const asked = waiting;
      waiting = [];
      signedUrls([...new Set(asked.map((one) => one.path))])
        .then((found) => asked.forEach((one) => one.done(found[one.path] ?? null)))
        .catch(() => asked.forEach((one) => one.done(null)));
    }, 16);
  });
}

const TRIES = 3;
/** Where to load a picture from. One picked on this phone is there already; the rest need a link, which lasts a minute. */
export function usePicture(id: string) {
  const here = id.includes('://');
  const [url, setUrl] = useState<string | null>(() => (here ? id : (cachedUrls([id])[id] ?? null)));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (here || (url && attempt === 0)) return;
    let live = true;
    const wait = setTimeout(() => {
      void linkTo(id).then((found) => {
        if (!live) return;
        if (found) setUrl(found);
        else if (attempt < TRIES) setAttempt((n) => n + 1);
      });
    }, attempt * 1500);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [here, id, attempt, url]);
  const failed = () => attempt < TRIES && setAttempt((n) => n + 1);
  return { source: url ? (here ? { uri: url } : { uri: url, cacheKey: id }) : undefined, failed };
}
