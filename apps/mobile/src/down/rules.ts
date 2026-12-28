import type { Down } from '@bubble/shared';

import { toDateString } from '@/events/rules';
import { listNames } from '@/hosting/rules';

/** What the line above the chat says once you're down. Null when you aren't. */
export function downLine(down: Down | null): string | null {
  if (!down?.on) return null;
  if (down.people.length === 0) return 'You’re down tonight. If someone else is, you’ll both know.';
  const names = down.people.map((p) => p.displayName);
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  return `${listNames(shown)} ${names.length === 1 ? 'is' : 'are'} down tonight too`;
}

/** A sensible start for something tonight: seven, or the next full hour once that has passed. Past midnight it is still tonight. */
export function startTonight(now = new Date()): { date: string; time: string } {
  const hour = now.getHours() < 5 ? now.getHours() + 1 : Math.max(19, now.getHours() + 1);
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour);
  return { date: toDateString(at), time: `${String(at.getHours()).padStart(2, '0')}:00` };
}
