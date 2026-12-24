import type { CatchUpItem } from '@bubble/shared';

/** Who it is from and where it went: "Mary → Book Club, Hiking", or just "Mary" for a private message. */
export function bylineText(item: CatchUpItem): { who: string; where: string | null } {
  const who = item.mine ? 'You' : item.author.displayName;
  if (item.kind === 'dm') return { who, where: null };
  if (item.kind === 'event') return { who, where: item.bubble.name };
  return { who, where: item.copies.map((copy) => copy.bubble.name).join(', ') };
}

export const bylineLabel = (item: CatchUpItem) => {
  const { who, where } = bylineText(item);
  return where ? `${who} to ${where}` : who;
};

/** Which bubble reactions and replies go to, said as a chip. */
export const replyingIn = (bubbleName: string) => `Replying in ${bubbleName}`;
