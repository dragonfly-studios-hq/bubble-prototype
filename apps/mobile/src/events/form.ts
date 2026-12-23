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
