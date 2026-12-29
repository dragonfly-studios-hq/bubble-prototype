import { schemas } from '@bubble/shared';

import { EMOJI_GROUPS } from '@/chat/emoji';
import { bump, quickEmoji, quickWords, recentEmoji, sortedWords } from '@/chat/reactionUse';
import { keyOfEmoji, reactionChips, WORDS } from '@/chat/words';

describe('the emoji list', () => {
  const all = EMOJI_GROUPS.flatMap((g) => g.emoji);

  it('only offers emoji the server accepts, each once', () => {
    expect(all.filter((e) => !schemas.isEmojiReaction(e))).toEqual([]);
    for (const group of EMOJI_GROUPS) expect(new Set(group.emoji).size).toBe(group.emoji.length);
  });

  it('keeps the six familiar emoji under their names', () => {
    expect(keyOfEmoji('👍')).toBe('like');
    expect(keyOfEmoji('🔥')).toBe('🔥');
  });
});

describe('what you use most', () => {
  it('starts with the usual five emoji and the first three words', () => {
    expect(quickEmoji({})).toEqual(['like', 'love', 'laugh', 'wow', 'celebrate']);
    expect(quickWords({})).toEqual(['wtf', 'lets_go', 'fr']);
  });

  it('puts what you use most first and keeps emoji and words apart', () => {
    let use = {};
    for (const key of ['🔥', '🔥', 'goated', 'sad', 'sad', 'sad']) use = bump(use, key);
    expect(quickEmoji(use)).toEqual(['sad', '🔥', 'like', 'love', 'laugh']);
    expect(quickWords(use)).toEqual(['goated', 'wtf', 'lets_go']);
    expect(sortedWords(use)).toHaveLength(WORDS.length);
    expect(sortedWords(use)[0]).toBe('goated');
    expect(recentEmoji(use).slice(0, 2)).toEqual(['sad', '🔥']);
  });

  it('keeps only the most used few', () => {
    let use: Record<string, number> = { '🔥': 9 };
    for (let i = 0; i < 40; i += 1) use = bump(use, `k${i}`);
    expect(Object.keys(use)).toHaveLength(30);
    expect(use['🔥']).toBe(9);
  });
});

describe('the chips under a message', () => {
  it('lists the familiar emoji, then other emoji, then the words', () => {
    const chips = reactionChips([
      { reaction: 'goated', count: 1, mine: false },
      { reaction: '🔥', count: 3, mine: true },
      { reaction: 'wow', count: 1, mine: false },
      { reaction: 'like', count: 0, mine: false },
    ]);
    expect(chips.map((c) => c.key)).toEqual(['wow', '🔥', 'goated']);
    expect(chips[1]).toMatchObject({ text: '🔥', word: null, count: 3, mine: true });
    expect(chips[2]!.word).toMatchObject({ label: 'goated' });
  });
});
