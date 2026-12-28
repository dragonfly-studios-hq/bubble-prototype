import type { ListCategory, ListItem } from '@bubble/shared';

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

/** Whether a chat message is short enough to be the name of something. */
export const fitsList = (text: string) => text.trim().length > 0 && text.trim().length <= 80;

/** The favorite in each ranking that has been compared, in the same order as the rankings. */
export const winners = (items: ListItem[]) => filled(items).flatMap((key) => items.filter((item) => item.category === key && item.rank === 1).slice(0, 1));
