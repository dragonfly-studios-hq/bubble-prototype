// Turns an iTunes Search reply into the few fields the cover-art function stores and shows. Kept free of Deno APIs so it
// can be tested with the rest of the shared code.

export const COVER_KINDS = ['music', 'movie', 'show', 'book', 'podcast'] as const;
export type CoverKind = (typeof COVER_KINDS)[number];
export type CoverCandidate = { title: string; subtitle: string; artwork: string };

export const MAX_COVERS = 3;
export const MAX_COVER_BYTES = 3 * 1024 * 1024;
const ARTWORK_HOSTS = ['mzstatic.com'];

export function cleanQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const query = value.replace(/\s+/g, ' ').trim();
  return query.length >= 2 && query.length <= 120 ? query : null;
}

export const isCoverKind = (value: unknown): value is CoverKind => COVER_KINDS.includes(value as CoverKind);

const SEARCH: Record<CoverKind, { media: string; entity: string }> = {
  music: { media: 'music', entity: 'song' },
  movie: { media: 'movie', entity: 'movie' },
  show: { media: 'tvShow', entity: 'tvSeason' },
  podcast: { media: 'podcast', entity: 'podcast' },
  book: { media: 'ebook', entity: 'ebook' },
};

/** Only the words being looked up leave the server. */
export function searchParams(query: string, kind: CoverKind): URLSearchParams {
  return new URLSearchParams({ term: query, ...SEARCH[kind], limit: '5' });
}

/** The 100-pixel picture the service lists, asked for at 600 pixels instead. */
export const upgradeArtwork = (url: string) => url.replace('100x100bb', '600x600bb');

/** Whether the picture is on a host we are willing to download from: the service's own, plus any the server names. */
export function trustedArtwork(value: string, extraHosts: string[] = []): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && !(extraHosts.length > 0 && url.protocol === 'http:')) return false;
  return [...ARTWORK_HOSTS, ...extraHosts].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 120) : '');

/** Up to three results that have a picture, each once, with the picture upgraded. */
export function parseItunes(data: unknown, kind: CoverKind, extraHosts: string[] = []): CoverCandidate[] {
  const rows = typeof data === 'object' && data !== null ? (data as { results?: unknown }).results : null;
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const found: CoverCandidate[] = [];
  for (const item of rows) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const small = typeof row.artworkUrl100 === 'string' ? row.artworkUrl100 : '';
    const artwork = small ? upgradeArtwork(small) : '';
    // A show or podcast is the collection; anything else is the item itself.
    const title = kind === 'show' || kind === 'podcast' ? text(row.collectionName) || text(row.trackName) : text(row.trackName) || text(row.collectionName);
    if (!artwork || !title || seen.has(artwork) || !trustedArtwork(artwork, extraHosts)) continue;
    seen.add(artwork);
    found.push({ title, subtitle: text(row.artistName), artwork });
    if (found.length === MAX_COVERS) break;
  }
  return found;
}
