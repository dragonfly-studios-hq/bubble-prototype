// A throwback is a line from the bubble's lore, or an album, that is old enough to have been forgotten.
// It is picked from what is already there, the same one all day, and says how long ago in plain words.
import type { Data } from './store';

export type Throwback = { id: string; kind: 'line' | 'album'; text: string; at: number; by: string | null; /** For an album: a photo off it. */ photo?: string; albumId?: string };

const DAY = 86_400_000;
const OLD = 30 * DAY;

/** "3 months ago", "a year ago": whole months and years, and never more exact than the memory is. */
export function howLong(at: number, now = Date.now()): string {
  const days = Math.floor((now - at) / DAY);
  if (days < 7) return days <= 1 ? 'yesterday' : `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} ${days < 14 ? 'week' : 'weeks'} ago`;
  const months = Math.round(days / 30.4);
  if (months < 12) return `${months} ${months === 1 ? 'month' : 'months'} ago`;
  const years = Math.max(1, Math.floor(days / 365.25));
  return years === 1 ? 'a year ago' : `${years} years ago`;
}

const sum = (text: string) => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const today = (now: number) => new Date(now).toDateString();

/** The lines and albums old enough to bring back. */
export function throwbacks(data: Data, now = Date.now()): Throwback[] {
  const lines = data.lines.map((l): Throwback => ({ id: l.id, kind: 'line', text: l.text, at: l.at, by: l.by }));
  const albums = data.albums.filter((a) => a.photos.length > 0).map((a): Throwback => ({ id: a.id, kind: 'album', text: a.title, at: a.at, by: null, albumId: a.id, photo: a.photos.find((p) => p.contentType !== 'video/mp4')?.path }));
  return [...lines, ...albums].filter((one) => now - one.at >= OLD);
}

/** Today's throwback. One that lands on a round number of months or years today wins, and otherwise the day picks. */
export function throwbackFor(data: Data, now = Date.now()): Throwback | null {
  const old = throwbacks(data, now);
  if (old.length === 0) return null;
  const round = (one: Throwback) => {
    const then = new Date(one.at);
    const on = new Date(now);
    const months = (on.getFullYear() - then.getFullYear()) * 12 + on.getMonth() - then.getMonth();
    return months > 0 && months % 3 === 0 && Math.abs(on.getDate() - then.getDate()) <= 1;
  };
  const sorted = [...old].sort((a, b) => a.id.localeCompare(b.id));
  return sorted.find(round) ?? sorted[sum(today(now)) % sorted.length]!;
}
