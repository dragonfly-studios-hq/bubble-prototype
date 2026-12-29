import type { ChatReactionKey, ReactionSummary, WordReactionKey } from '@bubble/shared';

import { REACTIONS } from '@/feed/rules';

export type Word = {
  key: WordReactionKey;
  label: string;
  /** What sits in front of the word, so a reaction reads as a sticker rather than as plain text. */
  icon: string;
  /** The sticker's colour. Pale on purpose, with dark text, so it reads the same in light and dark. */
  tint: string;
  /** A few degrees of lean, as if it had been stuck on by hand. */
  tilt: number;
};

/** The words people can react with in the chat, in the order they are listed when nothing has been used yet. */
export const WORDS: Word[] = [
  { key: 'wtf', label: 'wtf', icon: '😳', tint: '#ffd6df', tilt: -3 },
  { key: 'lets_go', label: 'let’s go', icon: '🚀', tint: '#d3f3dd', tilt: 2 },
  { key: 'fr', label: 'fr', icon: '💯', tint: '#ffe8b3', tilt: -2 },
  { key: 'iconic', label: 'iconic', icon: '👑', tint: '#e6d9ff', tilt: 3 },
  { key: 'no_way', label: 'no way', icon: '🤯', tint: '#ffd9c4', tilt: -2 },
  { key: 'goated', label: 'goated', icon: '🐐', tint: '#d4eaff', tilt: 2 },
  { key: 'ack', label: 'ack', icon: '👌', tint: '#e3e3ec', tilt: -3 },
  { key: 'same', label: 'same', icon: '🤝', tint: '#d0f1ee', tilt: 3 },
  { key: 'ty', label: 'ty', icon: '🙏', tint: '#ffdcee', tilt: -2 },
  { key: 'bless', label: 'bless', icon: '😇', tint: '#fff2bf', tilt: 2 },
];

const WORD_KEYS = new Set<string>(WORDS.map((w) => w.key));
export const isWordKey = (key: string): key is WordReactionKey => WORD_KEYS.has(key);
export const wordFor = (key: string) => WORDS.find((w) => w.key === key);

/** The six emoji people already know are stored under a name; any other emoji is stored as itself. */
export const emojiOf = (key: string) => REACTIONS.find((r) => r.key === key)?.emoji ?? key;
export const keyOfEmoji = (emoji: string): ChatReactionKey => REACTIONS.find((r) => r.emoji === emoji)?.key ?? emoji;
/** What to call a reaction aloud. */
export const reactionLabel = (key: string) => wordFor(key)?.label ?? REACTIONS.find((r) => r.key === key)?.label ?? key;

export type ReactionChip = { key: ChatReactionKey; text: string; label: string; word: Word | null; count: number; mine: boolean };

/** What to show under a message: the six emoji first, then any other emoji, then the words, leaving out the ones nobody used. */
export function reactionChips(reactions: ReactionSummary[]): ReactionChip[] {
  const used = reactions.filter((r) => r.count > 0);
  const chip = (r: ReactionSummary): ReactionChip => {
    const word = wordFor(r.reaction) ?? null;
    return { key: r.reaction, text: word ? word.label : emojiOf(r.reaction), label: reactionLabel(r.reaction), word, count: r.count, mine: r.mine };
  };
  const known = REACTIONS.flatMap(({ key }) => used.filter((r) => r.reaction === key));
  const others = used.filter((r) => !isWordKey(r.reaction) && !REACTIONS.some((k) => k.key === r.reaction));
  const words = WORDS.flatMap(({ key }) => used.filter((r) => r.reaction === key));
  return [...known, ...others, ...words].map(chip);
}
