import type { Game } from '@bubble/shared';

const pad = (n: number) => String(n).padStart(2, '0');

/** The phone's own date as YYYY-MM-DD. A game's day ends at your own midnight. */
export function localDay(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The date `days` after a YYYY-MM-DD one, still in YYYY-MM-DD. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return localDay(new Date(y, m - 1, d + days));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDay(day: string): string {
  const [, m, d] = day.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${d}`;
}

export const WEEK_CHOICES = [
  { key: '1', label: '1 week' },
  { key: '2', label: '2 weeks' },
  { key: '4', label: '4 weeks' },
] as const;

/** The winners of a finished game, for a line of text. */
export function winnersLine(winners: string[]): string {
  if (winners.length === 0) return 'Nobody scored';
  if (winners.length === 1) return `${winners[0]} won`;
  if (winners.length === 2) return `${winners[0]} and ${winners[1]} tied`;
  return `${winners.length} people tied`;
}

/** What a game's card says under its title. */
export function gameLine(game: Game): string {
  if (game.state === 'upcoming') return `Starts ${shortDay(game.startsOn)}`;
  if (game.state === 'complete') return `${winnersLine(game.winners)} · ended ${shortDay(game.endsOn)}`;
  if (game.kind === 'checkin') return game.playedToday ? 'You checked in today' : (game.activity ?? 'Check in today');
  return game.playedToday ? 'You answered today' : 'Today’s question is waiting';
}

export const points = (n: number) => (n === 1 ? '1 point' : `${n} points`);

/** A question is ready to send with 2–4 filled answers and one of them marked right. */
export function questionReady(question: string, options: string[], answer: number | null): boolean {
  const filled = options.map((o) => o.trim()).filter(Boolean);
  return question.trim() !== '' && filled.length >= 2 && answer !== null && (options[answer]?.trim() ?? '') !== '';
}
