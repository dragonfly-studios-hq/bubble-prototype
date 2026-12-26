import type { EventDetail, EventSummary, House } from '@bubble/shared';

import { formatClock, formatDay, toDateString } from '@/events/rules';
import { zonedParts } from '@/home/rules';

type Person = { userId: string; displayName: string };

/** Whoever planned it, then anyone they shared the keys with. */
export const hostsOf = (event: Pick<EventDetail, 'organizerId' | 'organizerName' | 'house'>): Person[] => [
  { userId: event.organizerId, displayName: event.organizerName },
  ...(event.house?.cohosts ?? []),
];

export function listNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Guests by answer. Hosts are left out: nobody counts themselves among their own guests. */
export function guestsOf(event: EventDetail) {
  const hosts = new Set(hostsOf(event).map((h) => h.userId));
  const said = (response: string) => event.responses.filter((r) => r.response === response && !hosts.has(r.userId)).map((r) => ({ userId: r.userId, displayName: r.name }));
  return { coming: said('yes'), deciding: said('maybe'), missing: said('no') };
}

export const canOpenDoor = (event: EventDetail, now: number) => event.hosting && event.phase === 'planned' && event.house !== null && Date.parse(event.house.opensFrom) <= now;

/** "from 4:30 PM", with the day unless that is today. */
export function opensLabel(house: House, now: number, zone: string): string {
  const { date, time } = zonedParts(house.opensFrom, zone);
  const clock = formatClock(time);
  return date === toDateString(new Date(now)) ? `from ${clock}` : `from ${formatDay(date)}, ${clock}`;
}

/** Guests who came or said they would can thank the host once it's over. */
export const canThank = (event: EventDetail, userId: string) =>
  event.phase === 'over' && !event.hosting && (event.myResponse === 'yes' || !!event.house?.inside.some((p) => p.userId === userId));

/** The small line above the title. */
export function eyebrow(event: EventDetail): string {
  const names = listNames(hostsOf(event).map((h) => h.displayName));
  if (event.status === 'cancelled') return 'Cancelled';
  if (event.status === 'proposed') return event.hosting ? 'You’re finding a date' : `${event.organizerName} is finding a date`;
  if (event.phase === 'over') return event.hosting ? 'You hosted' : `Hosted by ${names}`;
  if (event.phase === 'open') return event.hosting ? 'You’re hosting. The door’s open' : 'The door’s open';
  return event.hosting ? 'You’re hosting' : `${names}, your host${event.house?.cohosts.length ? 's' : ''}`;
}

export function lengthLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = minutes / 60;
  const shown = Number.isInteger(hours * 2) ? String(hours) : hours.toFixed(1);
  return `About ${shown} ${shown === '1' ? 'hour' : 'hours'}`;
}

/** What a plan says instead of asking you to answer: you're hosting it, its door is open, or it's over. */
export function nightStatus(event: EventSummary): string | null {
  if (event.phase === 'open') return event.hosting ? 'Your door’s open' : 'The door’s open';
  if (event.phase === 'over') return event.hosting ? 'You hosted' : 'See how it went';
  return event.hosting ? 'You’re hosting' : null;
}

export const hostedLine = (nights: number, thanks: number) =>
  `${nights} ${nights === 1 ? 'night' : 'nights'} hosted${thanks > 0 ? `, ${thanks} ${thanks === 1 ? 'thank-you' : 'thank-yous'}` : ''}`;
