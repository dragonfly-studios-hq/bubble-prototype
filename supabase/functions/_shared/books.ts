// Turns an Open Library search reply into the few fields the app shows. Kept free of Deno APIs so it can be tested with
// the rest of the shared code.

export type BookResult = { title: string; author: string; url: string };

export const MAX_RESULTS = 5;

/** The text to search for, or null when it is too short or too long to be worth sending. */
export function cleanQuery(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const query = value.replace(/\s+/g, ' ').trim();
  return query.length >= 2 && query.length <= 120 ? query : null;
}

const WORK_KEY = /^\/works\/OL\d+W$/;

export function parseOpenLibrary(data: unknown): BookResult[] {
  const docs = typeof data === 'object' && data !== null ? (data as { docs?: unknown }).docs : null;
  if (!Array.isArray(docs)) return [];
  const seen = new Set<string>();
  const results: BookResult[] = [];
  for (const item of docs) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    const key = typeof row.key === 'string' ? row.key : '';
    const title = typeof row.title === 'string' ? row.title.trim().slice(0, 120) : '';
    if (!WORK_KEY.test(key) || !title || seen.has(key)) continue;
    seen.add(key);
    const authors = Array.isArray(row.author_name) ? row.author_name : [];
    const author = typeof authors[0] === 'string' ? authors[0].trim().slice(0, 120) : '';
    results.push({ title, author, url: `https://openlibrary.org${key}` });
    if (results.length === MAX_RESULTS) break;
  }
  return results;
}
