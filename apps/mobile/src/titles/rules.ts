import type { SettledTitle, Sunday, Title, TitleKey } from '@bubble/shared';

import { listNames } from '@/hosting/rules';

type Kind = { name: string; how: string; count(n: number): string };
const some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What each title is called until a group renames it, how you get it, and how its count reads. Three flatter, three don't. */
export const KINDS: Record<TitleKey, Kind> = {
  host: { name: 'Best Host', how: 'Host a night people come to', count: (n) => `${some(n, 'night')} hosted` },
  around: { name: 'Always There', how: 'Show up to the most plans', count: (n) => `there ${some(n, 'time')}` },
  taste: { name: 'Taste Maker', how: 'Have others pick what you put on the List', count: (n) => `picked ${some(n, 'time')}` },
  talk: { name: 'Main Character', how: 'Be the answer to the question of the day', count: (n) => `named ${some(n, 'time')}` },
  late: { name: 'Never On Time', how: 'Arrive fashionably late', count: (n) => `late ${some(n, 'time')}` },
  oracle: { name: 'The Oracle', how: 'Call bets right when somebody disagrees', count: (n) => `called ${some(n, 'bet')} right` },
  maybe: { name: 'Professional Maybe', how: 'Say maybe more than anyone', count: (n) => some(n, 'maybe') },
};

export const titleName = (title: { key: TitleKey; name: string | null }) => title.name ?? KINDS[title.key].name;

/** How close it is right now. Counts are live, but titles only change hands on Sunday. */
export function raceLine(title: Title, userId: string): string {
  const { holder, standings, needs } = title;
  const leader = standings[0];
  if (!holder) {
    if (!leader) return KINDS[title.key].how;
    if (leader.count < needs) return `${KINDS[title.key].how}. ${leader.userId === userId ? 'You have' : `${leader.displayName} has`} ${leader.count} of ${needs}.`;
    return leader.userId === userId ? 'Yours on Sunday, if it stays like this.' : `${leader.displayName} gets it on Sunday, if it stays like this.`;
  }
  const mine = holder.userId === userId;
  const held = standings.find((p) => p.userId === holder.userId)?.count ?? 0;
  const next = standings.find((p) => p.userId !== holder.userId);
  if (!next) return 'Unchallenged.';
  const you = next.userId === userId;
  const who = you ? 'You' : next.displayName;
  const behind = held - next.count;
  if (behind < 0) return you ? 'You’re ahead. Hold on until Sunday.' : `${who} is ahead.${mine ? ' You have until Sunday.' : ''}`;
  if (behind === 0) return you ? 'You’ve caught up. One more takes it.' : `${who} has caught up.`;
  if (behind === 1) return you ? 'You’re one behind.' : `${who} is one behind.`;
  return you ? `You have ${next.count}.` : `${who} has ${next.count}.`;
}

/** Everyone's titles by person, for the list of members. */
export function titlesByPerson(titles: Title[]): Map<string, string[]> {
  const held = new Map<string, string[]>();
  for (const title of titles) {
    if (title.holder && title.active) held.set(title.holder.userId, [...(held.get(title.holder.userId) ?? []), titleName(title)]);
  }
  return held;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const inWords = (n: number) => WORDS[n] ?? String(n);
export const seasonName = (number: number) => `Season ${inWords(number)}`;

/** What moved, with anything about you first. */
export function movesFor(titles: SettledTitle[], userId: string): SettledTitle[] {
  const about = (t: SettledTitle) => (t.holder.userId === userId ? 0 : t.from?.userId === userId ? 1 : t.from ? 2 : 3);
  return titles.filter((t) => t.moved).sort((a, b) => about(a) - about(b));
}

/** One change of hands as a headline. */
export function moveLine(title: SettledTitle, userId: string): string {
  const name = titleName(title);
  if (title.holder.userId === userId) return title.from ? `You took ${name} from ${title.from.displayName}` : `You’re ${name}`;
  if (title.from?.userId === userId) return `${title.holder.displayName} took ${name} from you`;
  return `${title.holder.displayName} is ${name}`;
}

/** Titles gathered by who holds them, so one person's good week is one row. */
export function byHolder(titles: SettledTitle[]): { person: SettledTitle['holder']; names: string; from: string[] }[] {
  const rows = new Map<string, SettledTitle[]>();
  for (const title of titles) rows.set(title.holder.userId, [...(rows.get(title.holder.userId) ?? []), title]);
  return [...rows.values()].map((held) => ({
    person: held[0]!.holder,
    names: listNames(held.map(titleName)),
    from: held.flatMap((t) => (t.from ? [`${titleName(t)} was ${t.from.displayName}’s.`] : [])),
  }));
}

/** The line under it: what it took, and that whoever lost it already knows. */
export function becauseLine(title: SettledTitle, userId: string): string {
  const count = KINDS[title.key].count(title.count);
  const told = title.from && title.from.userId !== userId && title.holder.userId !== userId ? ` ${title.from.displayName} has been told.` : '';
  return `${count.charAt(0).toUpperCase()}${count.slice(1)}.${told}`;
}

export function sundayHeadline(sunday: Sunday, userId: string): string {
  const [lead] = movesFor(sunday.titles, userId);
  if (lead) return moveLine(lead, userId);
  if (sunday.number === 8) return `${seasonName(sunday.season)} is over`;
  return sunday.titles.length > 0 ? 'Nobody lost a title' : 'You got together';
}

export const togetherLine = (n: number) => (n === 0 ? 'A quiet week.' : `You got together ${n === 1 ? 'once' : n === 2 ? 'twice' : `${inWords(n)} times`} this week.`);

/** "6 of 8 weeks", for a season that is over. */
export const metLine = (marks: (boolean | null)[]) => `You got together in ${marks.filter(Boolean).length} of ${marks.length} weeks`;

/** When titles next change hands, in this phone's time. */
export function nextLine(nextAt: string, now: number): string {
  const at = new Date(nextAt);
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', ...(at.getMinutes() ? { minute: '2-digit' } : {}) });
  const today = new Date(now).toDateString() === at.toDateString();
  return `Titles change hands ${today ? 'today' : at.toLocaleDateString('en-US', { weekday: 'long' })} at ${time}.`;
}
