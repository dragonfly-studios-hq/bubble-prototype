import type { Bet, BetHours, BetResult, BetSide } from '@bubble/shared';

import { listNames } from '@/hosting/rules';

export const TIMES: { key: `${BetHours}`; label: string }[] = [
  { key: '1', label: 'An hour' },
  { key: '24', label: 'A day' },
  { key: '168', label: 'A week' },
];

const RESULTS: Record<BetResult, string> = { yes: 'It happened', no: 'It didn’t happen', off: 'It’s off' };

const clock = (at: Date) => at.toLocaleTimeString('en-US', { hour: 'numeric', ...(at.getMinutes() ? { minute: '2-digit' } : {}) });

/** "9 PM" today, "Friday at 9 PM" this week. Bets never stay open longer than that. */
export function closesWhen(iso: string, now: number): string {
  const at = new Date(iso);
  const today = new Date(now).toDateString() === at.toDateString();
  return today ? clock(at) : `${at.toLocaleDateString('en-US', { weekday: 'long' })} at ${clock(at)}`;
}

/** Everyone who ended up on the wrong side. Nobody, while it is going or when it was called off. */
export const losersOf = (bet: Bet) => (bet.result === 'yes' ? bet.no : bet.result === 'no' ? bet.yes : []);

const names = (people: Bet['yes'], userId: string) =>
  listNames([...people.filter((p) => p.userId === userId).map(() => 'You'), ...people.filter((p) => p.userId !== userId).map((p) => p.displayName)]);

/** Where a bet stands, in a sentence. */
export function betLine(bet: Bet, userId: string, now: number): string {
  if (bet.result) {
    const lost = losersOf(bet);
    if (bet.result === 'off') return 'Called off.';
    return `${RESULTS[bet.result]}.${lost.length > 0 ? ` ${names(lost, userId)} lost.` : ''}`;
  }
  if (bet.said) {
    const { by, result } = bet.said;
    const what = { yes: 'it happened', no: 'it didn’t happen', off: 'it’s off' }[result];
    if (by?.userId === userId) return `You said ${what}. That stands tomorrow if nobody objects.`;
    return `${by?.displayName ?? 'Someone'} says ${what}.`;
  }
  if (bet.disputed) return 'You can’t all be right. It’s open until one side gives in.';
  if (Date.parse(bet.closesAt) <= now) return 'Sides are locked.';
  return `Pick a side by ${closesWhen(bet.closesAt, now)}`;
}

/** You can say how it ended once you are on a side, until it is over. */
export const canSettle = (bet: Bet) => bet.mine !== null && bet.result === null;

/** The other side has said how it ended and it's yours to agree. */
export const awaitsYou = (bet: Bet) => canSettle(bet) && bet.said !== null && bet.said.side !== bet.mine;

export const ENDINGS: { key: BetResult; label: string }[] = [
  { key: 'yes', label: 'It happened' },
  { key: 'no', label: 'It didn’t happen' },
  { key: 'off', label: 'Call it off' },
];

/** A side for a screen reader: "Yes, Dev and Ana". */
export const sideLabel = (side: BetSide, people: Bet['yes'], userId: string) => `${side === 'yes' ? 'Yes' : 'No'}, ${people.length > 0 ? names(people, userId) : 'nobody yet'}`;
