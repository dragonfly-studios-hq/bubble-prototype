import type { Bubble, MergeAfter } from '@bubble/shared';

import { formatDay, fromDateString, toDateString } from '@/events/rules';

const DAY = 86_400_000;

/** "tonight", "tomorrow night" or "Saturday night" this week, otherwise "on Sat, Mar 3". */
export function nightWords(night: string, now: number): string {
  const days = Math.round((fromDateString(night).getTime() - fromDateString(toDateString(new Date(now))).getTime()) / DAY);
  if (days === 0) return 'tonight';
  if (days === 1) return 'tomorrow night';
  if (days > 1 && days < 7) return `${fromDateString(night).toLocaleDateString('en-US', { weekday: 'long' })} night`;
  return `on ${formatDay(night)}`;
}

/** What the line above a merge's chat says. It pops at noon where it was started, so the hour is this phone's. */
export function popsLine(merge: NonNullable<Bubble['merge']>, now: number): string {
  const at = new Date(merge.popsAt);
  const days = Math.round((fromDateString(toDateString(at)).getTime() - fromDateString(toDateString(new Date(now))).getTime()) / DAY);
  const clock = at.toLocaleTimeString('en-US', { hour: 'numeric', ...(at.getMinutes() ? { minute: '2-digit' } : {}) });
  // iPhones put a narrow space before PM.
  const time = /^12\sPM$/.test(clock) ? 'noon' : clock;
  const day = days <= 0 ? 'today' : days === 1 ? 'tomorrow' : days < 7 ? at.toLocaleDateString('en-US', { weekday: 'long' }) : formatDay(toDateString(at));
  return `One night only. Pops ${day} at ${time}.`;
}

/** Bubbles that last. A merge is only here for a night, so it can't hold posts or be merged again. */
export const lasting = (bubbles: Bubble[]) => bubbles.filter((b) => !b.merge);

/** Bubbles you could bring to a merge that `from` asked for. */
export const canBring = (bubbles: Bubble[], from: string) => lasting(bubbles).filter((b) => b.role === 'admin' && b.id !== from);

/** "Last night" the day after, otherwise the date. */
export function afterEyebrow(night: string, now: number): string {
  const days = Math.round((fromDateString(toDateString(new Date(now))).getTime() - fromDateString(night).getTime()) / DAY);
  return days === 1 ? 'Last night' : formatDay(night);
}

export function afterLine(merge: Pick<MergeAfter, 'people' | 'photos'>): string {
  const people = merge.people.length + 1;
  const photos = merge.photos.length;
  if (photos === 0) return `${people} people, one night. The bubble popped.`;
  return `${people} people, ${photos} ${photos === 1 ? 'photo' : 'photos'}. The bubble popped, but the ${photos === 1 ? 'photo is' : 'photos are'} yours to keep.`;
}
