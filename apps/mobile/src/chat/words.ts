import type { ChatReactionKey, ReactionSummary, WordReactionKey } from '@bubble/shared';

import { REACTIONS } from '@/feed/rules';

/** The words people can react with in the chat, in the order the menu shows them. */
export const WORDS: { key: WordReactionKey; label: string }[] = [
  { key: 'wtf', label: 'wtf' },
  { key: 'lets_go', label: 'let’s go' },
  { key: 'fr', label: 'fr' },
  { key: 'iconic', label: 'iconic' },
  { key: 'no_way', label: 'no way' },
  { key: 'goated', label: 'goated' },
  { key: 'ack', label: 'ack' },
  { key: 'same', label: 'same' },
  { key: 'ty', label: 'ty' },
  { key: 'bless', label: 'bless' },
];

export type ReactionChip = { key: ChatReactionKey; text: string; label: string; word: boolean; count: number; mine: boolean };

/** What to show under a message: the emoji first, then the words, in the menu's order, leaving out the ones nobody used. */
export function reactionChips(reactions: ReactionSummary[]): ReactionChip[] {
  const all = [
    ...REACTIONS.map((r) => ({ key: r.key as ChatReactionKey, text: r.emoji, label: r.label, word: false })),
    ...WORDS.map((w) => ({ key: w.key as ChatReactionKey, text: w.label, label: w.label, word: true })),
  ];
  return all.flatMap((r) => {
    const found = reactions.find((x) => x.reaction === r.key);
    return found && found.count > 0 ? [{ ...r, count: found.count, mine: found.mine }] : [];
  });
}
