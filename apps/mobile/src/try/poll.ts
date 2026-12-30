// TRIAL: a poll is a question and a few answers. Each member gets one vote, and can change it.
export type PollOption = { id: string; text: string; votes: string[] };

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;

/** What was typed, trimmed, without blanks or repeats, and no more than a poll can hold. */
export function cleanOptions(texts: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const text of texts) {
    const one = text.trim().replace(/\s+/g, ' ');
    const key = one.toLowerCase();
    if (!one || seen.has(key)) continue;
    seen.add(key);
    kept.push(one);
  }
  return kept.slice(0, MAX_OPTIONS);
}

/** Your vote moves to this answer. Pressing the answer you already picked takes your vote back. */
export function castVote(options: PollOption[], who: string, id: string): PollOption[] {
  return options.map((o) => ({
    ...o,
    votes: o.id === id ? (o.votes.includes(who) ? o.votes.filter((v) => v !== who) : [...o.votes, who]) : o.votes.filter((v) => v !== who),
  }));
}

export const votesIn = (options: PollOption[]) => options.reduce((sum, o) => sum + o.votes.length, 0);

/** How much of the bar an answer fills, from 0 to 1. Nothing fills until somebody has voted. */
export const share = (options: PollOption[], id: string) => {
  const all = votesIn(options);
  return all === 0 ? 0 : (options.find((o) => o.id === id)?.votes.length ?? 0) / all;
};
