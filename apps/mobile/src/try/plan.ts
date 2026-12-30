// TRIAL: the pure parts of making a plan: the days and places a description names, cover ideas, and what to ask the group.
import { formatClock, formatDay } from '@/events/rules';

export type Slot = { date: string; time: string };

export const REMINDERS = [1, 2, 6, 24, 48] as const;
export const MAX_SLOTS = 5;
export const MAX_PLACES = 4;

export const reminderWord = (hours: number) => (hours % 24 === 0 ? `${hours / 24} day${hours === 24 ? '' : 's'}` : `${hours} hour${hours === 1 ? '' : 's'}`);

/** Slots in time order with repeats dropped. */
export function cleanSlots(slots: Slot[]): Slot[] {
  const seen = new Set<string>();
  return slots
    .filter((s) => {
      const key = `${s.date} ${s.time}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    .slice(0, MAX_SLOTS);
}

/** Places trimmed, with blanks and case-insensitive repeats dropped. */
export function cleanPlaces(places: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of places) {
    const place = raw.trim().replace(/\s+/g, ' ');
    const key = place.toLowerCase();
    if (!place || seen.has(key)) continue;
    seen.add(key);
    out.push(place);
  }
  return out.slice(0, MAX_PLACES);
}

export const slotWord = (slot: Slot) => `${formatDay(slot.date)}, ${formatClock(slot.time)}`;

/** The polls a plan with more than one time or place starts with. A single time and place needs none. */
export function planPolls(title: string, slots: Slot[], places: string[]): { question: string; answers: string[] }[] {
  const polls: { question: string; answers: string[] }[] = [];
  if (slots.length > 1) polls.push({ question: `When works for ${title}?`, answers: slots.map(slotWord) });
  if (places.length > 1) polls.push({ question: `Where for ${title}?`, answers: places });
  return polls;
}

export type Look = { key: string; colors: [string, string]; icon: string };

const LOOKS: Record<string, Look> = {
  table: { key: 'table', colors: ['#f59e0b', '#be123c'], icon: 'fork.knife' },
  cup: { key: 'cup', colors: ['#a16207', '#451a03'], icon: 'cup.and.saucer.fill' },
  glass: { key: 'glass', colors: ['#7c3aed', '#be185d'], icon: 'wineglass.fill' },
  night: { key: 'night', colors: ['#312e81', '#0f172a'], icon: 'moon.stars.fill' },
  film: { key: 'film', colors: ['#1e293b', '#7f1d1d'], icon: 'film.fill' },
  music: { key: 'music', colors: ['#db2777', '#4338ca'], icon: 'music.note' },
  leaf: { key: 'leaf', colors: ['#16a34a', '#064e3b'], icon: 'leaf.fill' },
  sun: { key: 'sun', colors: ['#38bdf8', '#f59e0b'], icon: 'sun.max.fill' },
  wave: { key: 'wave', colors: ['#0ea5e9', '#1e3a8a'], icon: 'water.waves' },
  party: { key: 'party', colors: ['#f472b6', '#f59e0b'], icon: 'party.popper.fill' },
  ball: { key: 'ball', colors: ['#f97316', '#9a3412'], icon: 'figure.run' },
  star: { key: 'star', colors: ['#6366f1', '#ec4899'], icon: 'sparkles' },
};

const BY_KIND: [RegExp, string[]][] = [
  [/\b(brunch|breakfast|lunch|dinner|supper|potluck|bbq|barbecue|cookout|picnic)\b/i, ['table', 'sun', 'party']],
  [/\bcoffee\b/i, ['cup', 'sun', 'star']],
  [/\b(drinks|cocktails|beers|happy hour|karaoke)\b/i, ['glass', 'night', 'music']],
  [/\b(movie|film|cinema)\b/i, ['film', 'night', 'star']],
  [/\b(concert|gig|show|music)\b/i, ['music', 'night', 'party']],
  [/\b(birthday|party|house ?warming)\b/i, ['party', 'star', 'glass']],
  [/\b(hike|hiking|climb|climbing|run|running|camp|camping|park)\b/i, ['leaf', 'ball', 'sun']],
  [/\b(beach|swim|swimming|pool|surf)\b/i, ['wave', 'sun', 'leaf']],
  [/\b(bowling|game night|games night|poker|board games?)\b/i, ['ball', 'night', 'star']],
];

/** Three cover looks to swipe between, the first the best fit for what was written. */
export function coverIdeas(description: string): Look[] {
  const keys = BY_KIND.find(([match]) => match.test(description))?.[1] ?? ['star', 'sun', 'night'];
  return keys.map((k) => LOOKS[k]!);
}

export const lookOf = (cover?: string): Look | null => (cover?.startsWith('look:') ? LOOKS[cover.slice(5)] ?? null : null);
export const lookKey = (look: Look) => `look:${look.key}`;

/** When to remind people: the plan's start less the hours, or null when that has passed. */
export function remindAt(slot: Slot, hours: number, now = new Date()): Date | null {
  const [y, m, d] = slot.date.split('-').map(Number);
  const [h, min] = slot.time.split(':').map(Number);
  const at = new Date(y!, m! - 1, d!, h!, min!, 0);
  at.setHours(at.getHours() - hours);
  return at.getTime() > now.getTime() ? at : null;
}
