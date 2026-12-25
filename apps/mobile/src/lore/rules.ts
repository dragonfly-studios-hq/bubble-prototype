import type { Lore, PastMerge, Season } from '@bubble/shared';

export type Entry = { kind: 'lore'; key: string; lore: Lore } | { kind: 'season'; key: string; season: Season } | { kind: 'merge'; key: string; merge: PastMerge };

/**
 * Lore, finished seasons and nights merged with another bubble in one line of history, newest first. While there is more Lore to load, seasons and merges older than
 * the last of it wait, so nothing jumps in above what has been read.
 */
export function historyOf(items: Lore[], seasons: Season[], complete: boolean, merges: PastMerge[] = []): Entry[] {
  const oldest = items.at(-1);
  const reached = (at: string) => complete || (oldest !== undefined && Date.parse(at) >= Date.parse(oldest.createdAt));
  const rows: { at: number; entry: Entry }[] = [
    ...items.map((lore) => ({ at: Date.parse(lore.createdAt), entry: { kind: 'lore', key: lore.id, lore } as const })),
    ...seasons
      .filter((season) => reached(season.to))
      .map((season) => ({ at: Date.parse(season.to), entry: { kind: 'season', key: `season-${season.number}`, season } as const })),
    ...merges.filter((merge) => reached(merge.poppedAt)).map((merge) => ({ at: Date.parse(merge.poppedAt), entry: { kind: 'merge', key: merge.id, merge } as const })),
  ];
  return rows.sort((a, b) => b.at - a.at).map((row) => row.entry);
}

/** “In curly quotes” when somebody said it; as it is when it's just a thing that happened. */
export const quoted = (lore: Pick<Lore, 'text' | 'saidBy'>) => (lore.saidBy && lore.text ? `“${lore.text}”` : lore.text);

export function dateOf(lore: Pick<Lore, 'saidAt' | 'createdAt'>): string {
  return new Date(lore.saidAt ?? lore.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const keptBy = (lore: Pick<Lore, 'addedBy'>, userId: string) => (lore.addedBy ? `Kept by ${lore.addedBy.userId === userId ? 'you' : lore.addedBy.displayName}` : 'Lore');
