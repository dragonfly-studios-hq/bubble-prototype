import type { ListCategory, ListItem } from '@bubble/shared';

import { listNames } from '@/hosting/rules';
import { isVideoFile } from '@/media/rules';

export const CATEGORIES: { key: ListCategory; label: string; example: string }[] = [
  { key: 'food', label: 'Food', example: 'The dumpling place on Mott' },
  { key: 'watch', label: 'Watching', example: 'That heist film' },
  { key: 'books', label: 'Books', example: 'The one you lent out twice' },
  { key: 'music', label: 'Music', example: 'An album or a band' },
  { key: 'places', label: 'Places', example: 'The beach with no signal' },
  { key: 'other', label: 'Everything else', example: 'Board games, markets, dogs' },
];

export const categoryLabel = (key: ListCategory) => CATEGORIES.find((c) => c.key === key)!.label;
export const isCategory = (key: string | undefined): key is ListCategory => CATEGORIES.some((c) => c.key === key);

/** The rankings with something in them, fullest first, so a List opens on the one a group cares about. */
export function filled(items: ListItem[]): ListCategory[] {
  const count = (key: ListCategory) => items.filter((item) => item.category === key).length;
  return CATEGORIES.map((c) => c.key)
    .filter((key) => count(key) > 0)
    .sort((a, b) => count(b) - count(a));
}

/** "Won 5 of 7", or an invitation to compare it. */
export const standing = (item: ListItem) => (item.rank === null ? 'Not compared yet' : `Won ${item.wins} of ${item.picks}`);

/** The average of what people gave it, or null when nobody rated it. */
export function average(item: Pick<ListItem, 'takes'>): number | null {
  const given = item.takes.flatMap((take) => (take.rating === null ? [] : [take.rating]));
  return given.length === 0 ? null : given.reduce((sum, n) => sum + n, 0) / given.length;
}

/** "★ 4.5 from 2 people" */
export function starsLine(item: Pick<ListItem, 'takes'>): string | null {
  const stars = average(item);
  if (stars === null) return null;
  const people = new Set(item.takes.filter((take) => take.rating !== null).map((take) => take.by.userId)).size;
  return `★ ${Number(stars.toFixed(1))}${people > 1 ? ` from ${people} people` : ''}`;
}

/** Who has been, read or watched it, newest first: "You, Dev and Zoe". */
export function takersOf(item: Pick<ListItem, 'takes'>, userId: string): string {
  const names = new Map(item.takes.map((take) => [take.by.userId, take.by.userId === userId ? 'You' : take.by.displayName]));
  return listNames([...names.values()]);
}

/** The newest photo anyone put on a card about it. */
export const photoOf = (item: Pick<ListItem, 'takes'>) => item.takes.flatMap((take) => take.attachments).find((file) => !isVideoFile(file)) ?? null;

/** Whether a chat message is short enough to be the name of something. */
export const fitsList = (text: string) => text.trim().length > 0 && text.trim().length <= 80;

/** The favorite in each ranking that has been compared, in the same order as the rankings. */
export const winners = (items: ListItem[]) => filled(items).flatMap((key) => items.filter((item) => item.category === key && item.rank === 1).slice(0, 1));
