import type { ChatReactionKey, ReactionSummary } from '@bubble/shared';

/** Who gave each reaction besides the heart, which has its own place on a post. */
export type Given = Partial<Record<ChatReactionKey, string[]>>;

/** Gives or takes back your reaction, leaving everyone else's as they were. */
export function withReaction(reacts: Given, key: ChatReactionKey, me: string, on: boolean): Given {
  const { [key]: before = [], ...rest } = reacts;
  const all = [...before.filter((id) => id !== me), ...(on ? [me] : [])];
  return all.length > 0 ? { ...rest, [key]: all } : rest;
}

/** Every reaction you gave a post, the heart too. */
export const given = (post: { loves: string[]; reacts: Given }, me: string) =>
  new Set([...(post.loves.includes(me) ? ['love'] : []), ...Object.entries(post.reacts).flatMap(([key, who]) => (who?.includes(me) ? [key] : []))]);

/** The shape the chat's chips are drawn from. */
export const summaryOf = (reacts: Given, me: string): ReactionSummary[] => Object.entries(reacts).map(([reaction, who]) => ({ reaction: reaction as ReactionSummary['reaction'], count: who?.length ?? 0, mine: !!who?.includes(me) }));
