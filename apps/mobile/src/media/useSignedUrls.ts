import { SIGNED_URL_SECONDS } from '@bubble/shared';
import { useCallback, useEffect, useState } from 'react';

import { media } from '@/lib/supabase';

type Entry = { url: string; expiresAt: number };

const cache = new Map<string, Entry>();
// Refresh a little early so a URL never expires between being handed to the image view and being fetched.
const MARGIN_MS = 10_000;

const usable = (entry: Entry | undefined, now: number): entry is Entry => !!entry && entry.expiresAt - MARGIN_MS > now;

/** Signed URLs for the given paths that are still valid, without asking the server. */
export function cachedUrls(paths: string[], now = Date.now()): Record<string, string> {
  const found: Record<string, string> = {};
  for (const path of paths) {
    const entry = cache.get(path);
    if (usable(entry, now)) found[path] = entry.url;
  }
  return found;
}

/** Fetches signed URLs for any path that has none valid, then returns all that are readable. */
export async function signedUrls(paths: string[], now = Date.now()): Promise<Record<string, string>> {
  const missing = paths.filter((path) => !usable(cache.get(path), now));
  if (missing.length > 0) {
    const fresh = await media.signedUrls(missing);
    for (const [path, url] of Object.entries(fresh)) cache.set(path, { url, expiresAt: now + SIGNED_URL_SECONDS * 1000 });
  }
  return cachedUrls(paths, now);
}

export function clearSignedUrls() {
  cache.clear();
}

/**
 * Short-lived URLs for a post's files. The image cache is keyed by path, so a URL is only needed the first time a
 * file is shown. `reload` asks again after a failure.
 */
export function useSignedUrls(paths: string[]) {
  const key = paths.join('|');
  const [urls, setUrls] = useState<Record<string, string>>(() => cachedUrls(paths));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const wanted = key ? key.split('|') : [];
    signedUrls(wanted)
      .then((found) => {
        if (!live) return;
        setUrls(found);
        setFailed(Object.keys(found).length < wanted.length);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [key, attempt]);

  const reload = useCallback(() => {
    for (const path of key ? key.split('|') : []) cache.delete(path);
    setAttempt((n) => n + 1);
  }, [key]);

  return { urls, failed, reload };
}
