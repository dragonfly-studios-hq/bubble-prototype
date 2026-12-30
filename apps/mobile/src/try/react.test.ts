import { reactionsGiven, summaryOf, withReaction } from './react';

describe('post reactions', () => {
  it('gives a reaction without touching other people’s', () => {
    expect(withReaction({ love: ['Mira'] }, 'love', 'You', true)).toEqual({ love: ['Mira', 'You'] });
  });

  it('does not count the same person twice', () => {
    expect(withReaction({ love: ['You'] }, 'love', 'You', true)).toEqual({ love: ['You'] });
  });

  it('drops a reaction nobody has any more, and leaves the original alone', () => {
    const before = { fr: ['You'], love: ['Mira'] };
    expect(withReaction(before, 'fr', 'You', false)).toEqual({ love: ['Mira'] });
    expect(before).toEqual({ fr: ['You'], love: ['Mira'] });
  });

  it('copes with a post saved before reactions existed', () => {
    expect(withReaction(undefined, '🚀', 'You', true)).toEqual({ '🚀': ['You'] });
    expect(summaryOf(undefined, 'You')).toEqual([]);
  });

  it('says which reactions are yours', () => {
    const reacts = { fr: ['You', 'Dev'], love: ['Mira'] };
    expect(summaryOf(reacts, 'You')).toEqual([
      { reaction: 'fr', count: 2, mine: true },
      { reaction: 'love', count: 1, mine: false },
    ]);
    expect([...reactionsGiven(reacts, 'You')]).toEqual(['fr']);
  });
});
