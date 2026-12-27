import type { PlanAutofill } from '@bubble/shared';

import { formatClock, formatDay } from './rules';

/** Plans are in person only for now. Turn this on to offer online plans (a link instead of a place) again. */
export const ONLINE_PLANS = false;

export type DurationKey = 'none' | '30' | '60' | '90' | '120' | '180' | '240' | (string & {});

const BASE: { key: DurationKey; label: string }[] = [
  { key: 'none', label: 'Not set' },
  { key: '30', label: '30 min' },
  { key: '60', label: '1 hour' },
  { key: '90', label: '1½ hours' },
  { key: '120', label: '2 hours' },
  { key: '180', label: '3 hours' },
  { key: '240', label: '4 hours' },
];

const label = (minutes: number) =>
  minutes % 60 === 0 ? `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'}` : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

/** The usual lengths, plus the event's own when it was set to something else. */
export function durationOptions(current: number | null = null) {
  if (current === null || BASE.some((o) => o.key === String(current))) return BASE;
  return [...BASE, { key: String(current), label: label(current) }].sort((a, b) => Number(a.key === 'none' ? 0 : a.key) - Number(b.key === 'none' ? 0 : b.key));
}

export const durationToMinutes = (key: DurationKey) => (key === 'none' ? null : Number(key));
export const durationToKey = (minutes: number | null): DurationKey => (minutes === null ? 'none' : String(minutes));

/** Blank option boxes are ignored, so people can leave spare ones empty. */
export const cleanChoices = (choices: string[]) => choices.map((c) => c.trim()).filter(Boolean);

export type ReminderKey = 'none' | '15' | '60' | '120' | '1440';
export const REMINDERS: { key: ReminderKey; label: string }[] = [
  { key: 'none', label: 'No reminder' },
  { key: '15', label: '15 minutes before' },
  { key: '60', label: '1 hour before' },
  { key: '120', label: '2 hours before' },
  { key: '1440', label: '1 day before' },
];
export const DEFAULT_REMINDER: ReminderKey = '120';
export const reminderToMinutes = (key: ReminderKey) => (key === 'none' ? null : Number(key));

/** 'N minutes before' in whole units, for any reminder the server holds. */
export function reminderText(minutes: number) {
  if (minutes % 1440 === 0) return `${minutes / 1440} ${minutes === 1440 ? 'day' : 'days'} before`;
  if (minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? 'hour' : 'hours'} before`;
  return `${minutes} minutes before`;
}

/** The plan's title when the host skipped it: the first line of the description, cut at a word. */
export function titleFromDescription(description: string, max = 60) {
  const line = description.trim().split('\n')[0]?.trim() ?? '';
  if (line.length <= max) return line.replace(/[.!?]+$/, '');
  const cut = line.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 20)).trimEnd()}…`;
}

// How far the zone's wall clock is ahead of UTC at that instant, in milliseconds.
function zoneOffset(at: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(at / 1000) * 1000;
}

/** The instant a wall-clock date and time ('YYYY-MM-DD', 'HH:MM') happens in a time zone. */
export function zonedInstant(date: string, time: string, zone: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const wall = Date.UTC(y!, m! - 1, d!, h!, min!);
  const first = wall - zoneOffset(wall, zone);
  // Across a daylight-saving change the first guess can be an hour out, so check it once more.
  return new Date(wall - zoneOffset(first, zone));
}

export type DeadlineKey = 'day-before' | 'week';
export const DEADLINES: { key: DeadlineKey; label: string }[] = [
  { key: 'day-before', label: '1 day before the plan' },
  { key: 'week', label: 'In 7 days' },
];
const DAY = 86_400_000;

/**
 * When voting closes for a preset, or null when that moment has passed or isn't before the earliest date,
 * which the server would refuse.
 */
export function pollDeadline(key: DeadlineKey, dates: string[], time: string, zone: string, now = new Date()) {
  return slotsDeadline(key, dates.map((date) => ({ date, time })), zone, now);
}

/** The same, when each date has its own start time. */
export function slotsDeadline(key: DeadlineKey, slots: { date: string; time: string }[], zone: string, now = new Date()) {
  const earliest = slots.map((s) => zonedInstant(s.date, s.time, zone)).sort((a, b) => a.getTime() - b.getTime())[0];
  if (!earliest) return null;
  const at = key === 'day-before' ? new Date(earliest.getTime() - DAY) : new Date(now.getTime() + 7 * DAY);
  return at.getTime() > now.getTime() && at.getTime() < earliest.getTime() ? at : null;
}

/** One date a plan could happen on, with its own start time and optional length. */
export type DateSlot = { date: string; time: string; duration: DurationKey };

const slotOrder = (a: DateSlot, b: DateSlot) => (a.date + a.time).localeCompare(b.date + b.time);

/** The slots in the order they happen, which is the order the server stores them. */
export const sortedSlots = (slots: DateSlot[]) => [...slots].sort(slotOrder);

/** 'Sat, Mar 7 · 6:00 PM · 2 hours' */
export function describeSlot(slot: DateSlot) {
  const minutes = durationToMinutes(slot.duration);
  const length = minutes === null ? null : durationOptions(minutes).find((o) => o.key === slot.duration)?.label;
  return [`${formatDay(slot.date)} · ${formatClock(slot.time)}`, length].filter(Boolean).join(' · ');
}

/** A place on the form: its name or address, and where it is on the map when it was picked from a search. */
export type PlaceSlot = { label: string; lat?: number; lng?: number };

/** The parts of the form that autofill can fill in. */
export type AutofillField = 'title' | 'dates' | 'where' | 'places' | 'link' | 'notes';

export type AutofillValues = {
  title: string;
  slots: DateSlot[];
  kind: 'in_person' | 'online';
  places: PlaceSlot[];
  link: string;
  note: string;
};

const FIELD_WORDS: Record<AutofillField, string> = { title: 'title', dates: 'dates', where: 'where', places: 'places', link: 'link', notes: 'notes' };

/**
 * What to change on the form for what autofill found. Parts the host has edited themselves (`locked`) are never
 * touched, and anything the description didn't mention keeps its value. A date without a time or length takes the
 * form's first date's.
 */
export function autofillPatch(
  found: PlanAutofill,
  current: AutofillValues,
  locked: ReadonlySet<AutofillField>,
): { patch: Partial<AutofillValues>; filled: AutofillField[] } {
  const patch: Partial<AutofillValues> = {};
  const filled: AutofillField[] = [];
  const fill = <K extends keyof AutofillValues>(field: AutofillField, key: K, value: AutofillValues[K]) => {
    patch[key] = value;
    filled.push(field);
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const first = current.slots[0]!;

  if (!locked.has('title') && found.title && found.title !== current.title) fill('title', 'title', found.title);
  if (!locked.has('dates') && found.dates.length > 0) {
    const slots = sortedSlots(
      found.dates.map((d) => ({ date: d.date, time: d.time ?? first.time, duration: d.durationMinutes === null ? first.duration : durationToKey(d.durationMinutes) })),
    );
    if (!same(slots, current.slots)) fill('dates', 'slots', slots);
  }
  const kind = ONLINE_PLANS && !locked.has('where') && found.kind ? found.kind : current.kind;
  if (kind !== current.kind) fill('where', 'kind', kind);
  if (kind === 'online' && !locked.has('link') && found.link && found.link !== current.link) fill('link', 'link', found.link);
  if (kind === 'in_person' && !locked.has('places') && found.places.length > 0) {
    const places = found.places.map((label) => ({ label }));
    if (!same(places, current.places)) fill('places', 'places', places);
  }
  if (!locked.has('notes') && found.note && found.note !== current.note) fill('notes', 'note', found.note);
  return { patch, filled };
}

/** "Filled in dates and places" */
export function describeFilled(filled: AutofillField[]) {
  const words = filled.map((f) => FIELD_WORDS[f]);
  const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
  return `Filled in ${list}`;
}
