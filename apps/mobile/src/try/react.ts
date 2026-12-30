import type { ReactionSummary } from '@bubble/shared';

/** Who gave each reaction to a post, by reaction key (an emoji name, an emoji, or a word). */
export type Reacts = Record<string, string[]>;

/** Gives or takes back one person's reaction, leaving the rest as they were. */
export function withReaction(reacts: Reacts | undefined, key: string, name: string, on: boolean): Reacts {
  const next: Reacts = { ...reacts };
  const others = (next[key] ?? []).filter((who) => who !== name);
  const all = on ? [...others, name] : others;
  if (all.length > 0) next[key] = all;
  else delete next[key];
  return next;
}

export const reactionsGiven = (reacts: Reacts | undefined, name: string) => new Set(Object.keys(reacts ?? {}).filter((key) => reacts?.[key]?.includes(name)));

/** The shape the chat's chips are drawn from. */
export const summaryOf = (reacts: Reacts | undefined, name: string): ReactionSummary[] =>
  Object.entries(reacts ?? {}).map(([reaction, who]) => ({ reaction, count: who.length, mine: who.includes(name) }));
