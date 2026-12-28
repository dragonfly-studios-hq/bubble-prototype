import type { EventDetail, EventPage, EventRepeat, EventScope, EventSummary, Poll, RsvpResponse } from '@bubble/shared';

export const RSVP_OPTIONS: { key: RsvpResponse; label: string }[] = [
  { key: 'yes', label: 'Yes' },
  { key: 'maybe', label: 'Maybe' },
  { key: 'no', label: 'No' },
];

export const SCOPES: { key: EventScope; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'proposed', label: 'Needs a date' },
  { key: 'past', label: 'Past' },
];

export const REPEATS: { key: 'none' | EventRepeat; label: string }[] = [
  { key: 'none', label: 'Doesn’t repeat' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'fortnightly', label: 'Every 2 weeks' },
  { key: 'monthly', label: 'Monthly' },
];

export const COMMON_ZONES = [
  'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Sao_Paulo',
  'Europe/London', 'Europe/Paris', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore',
  'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland', 'UTC',
];

export const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' for the calendar day a picker shows, which is the device's own day. */
export const toDateString = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** 'HH:MM' for the wall-clock time a picker shows. */
export const toTimeString = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
/** 'HH:MM' for the wall-clock time an instant has in a time zone. */
export function localTimeIn(instant: string, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}
/** Noon on that day, so a daylight-saving shift can never move it to another date. */
export const fromDateString = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12, 0, 0);
};
export const fromTimeString = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h!, m!, 0);
};
export const addDays = (value: string, days: number) => {
  const date = fromDateString(value);
  date.setDate(date.getDate() + days);
  return toDateString(date);
};

/** 'Sat, Mar 3' for a calendar day written 'YYYY-MM-DD'. The day is already in the event's own time zone. */
export function formatDay(value: string) {
  const date = fromDateString(value);
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** '6:30 PM' for 'HH:MM' or 'HH:MM:SS'. */
export function formatClock(value: string) {
  const [h, m] = value.split(':').map(Number);
  return `${h! % 12 === 0 ? 12 : h! % 12}:${pad(m!)} ${h! < 12 ? 'AM' : 'PM'}`;
}

const zoneName = (zone: string) => zone.split('/').pop()!.replace(/_/g, ' ');

/** 'Sat, Mar 3 · 6:30 PM', adding the place's time zone when it isn't the viewer's. */
export function describeWhen(
  event: Pick<EventSummary, 'localDate' | 'localTime' | 'timeZone'>,
  viewerZone = deviceTimeZone(),
) {
  if (!event.localDate) return 'Date to be decided';
  const base = `${formatDay(event.localDate)} · ${formatClock(event.localTime)}`;
  return event.timeZone === viewerZone ? base : `${base} (${zoneName(event.timeZone)} time)`;
}

export const describeWhere = (event: Pick<EventSummary, 'locationKind' | 'place'> & { placeOpen?: boolean }) =>
  event.locationKind === 'online' ? 'Online' : (event.place ?? (event.placeOpen ? 'Place to be decided' : ''));

/** Whether people can still vote: the poll is undecided and its deadline, if any, hasn't passed. */
export const votingOpen = (poll: Pick<Poll, 'closed' | 'closesAt'>, now = new Date()) =>
  !poll.closed && !(poll.closesAt && new Date(poll.closesAt).getTime() <= now.getTime());

/** The options with the most votes, when at least one vote was cast. More than one means a tie. */
export function leaders(poll: Pick<Poll, 'options'>) {
  const top = Math.max(0, ...poll.options.map((o) => o.votes));
  return top === 0 ? [] : poll.options.filter((o) => o.votes === top);
}

/** 'Mar 3, 6:30 PM' in the viewer's own time zone, for when voting closes. */
export function formatDeadline(iso: string) {
  const date = new Date(iso);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${formatClock(toTimeString(date))}`;
}

/**
 * One line under a poll: when it closes, or what the host should do once it has.
 * `host` is true for whoever can decide the poll.
 */
export function pollNote(poll: Pick<Poll, 'closed' | 'closesAt' | 'options'>, host: boolean, now = new Date()) {
  if (poll.closed) return 'Decided.';
  if (votingOpen(poll, now)) return poll.closesAt ? `Voting closes ${formatDeadline(poll.closesAt)}.` : null;
  const top = leaders(poll);
  if (!host) return 'Voting is closed. The host will decide.';
  if (top.length === 0) return 'Voting is closed and nobody voted. It’s your call.';
  return top.length > 1 ? 'Voting is closed with a tie. It’s your call.' : 'Voting is closed. Pick the winner, or choose another.';
}

export const describeSeries = (series: EventSummary['series']) =>
  series
    ? `Gathering ${series.number} of ${series.count}, ${REPEATS.find((r) => r.key === series.frequency)?.label.toLowerCase()}`
    : null;

export const canManage = (event: Pick<EventDetail, 'organizerId'>, userId: string, isAdmin: boolean) =>
  event.organizerId === userId || isAdmin;

/** A picture can be removed by whoever uploaded it, the organizer, or an admin. */
export const canRemovePicture = (event: Pick<EventDetail, 'organizerId'>, ownerId: string, userId: string, isAdmin: boolean) =>
  ownerId === userId || canManage(event, userId, isAdmin);

export const countLabel = (counts: EventSummary['counts']) =>
  counts.maybe > 0 ? `${counts.yes} going, ${counts.maybe} maybe` : `${counts.yes} going`;

/** 'Blue Bottle Coffee' from 'Blue Bottle Coffee, 1, San Francisco, California': the full address lives on the plan page. */
export const placeName = (place: string) => place.split(',')[0]!.trim() || place;

/** What a plan in the chat says to the viewer, as one short phrase. Tone `ask` means they still have something to do. */
export function planStatus(
  plan: Pick<EventSummary, 'status' | 'placeOpen' | 'myResponse' | 'localDate'>,
): { label: string; tone: 'ask' | 'going' | 'quiet' } {
  if (plan.status === 'cancelled') return { label: 'Cancelled', tone: 'quiet' };
  if (plan.status === 'proposed' || plan.placeOpen) {
    const what = !plan.localDate && plan.placeOpen ? 'date and place' : plan.placeOpen ? 'place' : 'date';
    return { label: `Vote on the ${what}`, tone: 'ask' };
  }
  if (plan.myResponse === 'yes') return { label: 'You’re going ✓', tone: 'going' };
  if (plan.myResponse === 'maybe') return { label: 'You’re a maybe', tone: 'quiet' };
  if (plan.myResponse === 'no') return { label: 'You can’t go', tone: 'quiet' };
  return { label: 'Are you going?', tone: 'ask' };
}

export const EVENT_PICTURES_MAX = 20;
export const EVENT_PICTURES_PER_ADD = 4;
/** How many pictures can be chosen at once: up to 4, and never past 20 in total. */
export const pictureSlots = (used: number) => Math.min(EVENT_PICTURES_PER_ADD, Math.max(0, EVENT_PICTURES_MAX - used));

export type EventList = { items: EventSummary[]; cursor: EventPage['nextCursor'] };

/** Adds an older page, skipping events already shown. */
export function appendPage(list: EventList, page: EventPage): EventList {
  const seen = new Set(list.items.map((e) => e.id));
  return { items: [...list.items, ...page.items.filter((e) => !seen.has(e.id))], cursor: page.nextCursor };
}
