import type { EventSummary, RsvpResponse } from '@bubble/shared';

import { addDays, describeWhen, formatClock, toDateString } from '@/events/rules';

type Choice = { response: RsvpResponse; emoji: string; label: string };

const ALL: Choice[] = [
  { response: 'yes', emoji: '🎉', label: 'I’m going' },
  { response: 'maybe', emoji: '🤔', label: 'Maybe' },
  { response: 'no', emoji: '😕', label: 'Can’t go' },
];

/** What a plan says about the member's own answer, and the one-tap way to change it. */
export function rsvpStatus(response: RsvpResponse | null): { emoji: string; text: string; change: string | null; shortcut: RsvpResponse | null } {
  switch (response) {
    case 'yes':
      return { emoji: '🎉', text: 'You’re going', change: 'Change', shortcut: null };
    case 'maybe':
      return { emoji: '🤔', text: 'You haven’t decided', change: 'Decide', shortcut: null };
    case 'no':
      return { emoji: '😕', text: 'You’re not going', change: 'Change to yes', shortcut: 'yes' };
    default:
      return { emoji: '👋', text: 'Are you going?', change: null, shortcut: null };
  }
}

/** The answers to offer. Choosing the current one again would clear it, so it is left out. */
export const choicesFor = (response: RsvpResponse | null): Choice[] => ALL.filter((choice) => choice.response !== response);

/** "Tonight, 7:30 PM", "Tomorrow, 11:00 AM", or the day in full. Takes a plan already in the viewer's own time. */
export function whenSoon(event: EventSummary, now = new Date()): string {
  const today = toDateString(now);
  if (!event.startsAt || !event.localDate || !event.localTime) return describeWhen(event);
  const clock = formatClock(event.localTime);
  if (event.localDate === today) return `${event.localTime >= '17:00' ? 'Tonight' : 'Today'}, ${clock}`;
  if (event.localDate === addDays(today, 1)) return `Tomorrow, ${clock}`;
  return describeWhen(event);
}
