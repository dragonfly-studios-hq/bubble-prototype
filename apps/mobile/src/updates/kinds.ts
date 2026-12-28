import type { ActivityType, ListCategory } from '@bubble/shared';

export type UpdateType = Exclude<ActivityType, 'ask'>;

/** The small icon and the one word a card opens with. */
export const KINDS: { key: UpdateType; verb: string; icon: string }[] = [
  { key: 'read', verb: 'Read', icon: 'book' },
  { key: 'watched', verb: 'Watched', icon: 'film' },
  { key: 'went', verb: 'Went to', icon: 'mappin.and.ellipse' },
  { key: 'ate', verb: 'Ate', icon: 'fork.knife' },
  { key: 'cooked', verb: 'Cooked', icon: 'frying.pan' },
  { key: 'listened', verb: 'Listened to', icon: 'headphones' },
  { key: 'live_music', verb: 'Saw live', icon: 'music.mic' },
  { key: 'played', verb: 'Played', icon: 'gamecontroller' },
  { key: 'made', verb: 'Made', icon: 'paintbrush.pointed' },
  { key: 'bought', verb: 'Bought', icon: 'bag' },
  { key: 'tried', verb: 'Tried', icon: 'flag' },
  { key: 'hiked', verb: 'Hiked', icon: 'figure.hiking' },
  { key: 'ran', verb: 'Ran', icon: 'figure.run' },
  { key: 'did', verb: 'Did', icon: 'checkmark' },
];

export const kindOf = (type: ActivityType) => KINDS.find((kind) => kind.key === type) ?? KINDS[KINDS.length - 1]!;

/** The ranking a card joins by itself. The server decides the same way. */
export function listFor(type: ActivityType): ListCategory {
  if (type === 'ate' || type === 'cooked') return 'food';
  if (type === 'watched') return 'watch';
  if (type === 'read') return 'books';
  if (type === 'listened' || type === 'live_music') return 'music';
  if (type === 'went' || type === 'hiked') return 'places';
  return 'other';
}
