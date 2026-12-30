import { given, summaryOf, withReaction } from './react';

const ME = 'me';

describe('reactions on a post', () => {
  it('gives and takes back yours without touching anyone else’s, or counting you twice', () => {
    expect(withReaction({ wow: ['mira'] }, 'wow', ME, true)).toEqual({ wow: ['mira', ME] });
    expect(withReaction({ wow: ['mira', ME] }, 'wow', ME, true)).toEqual({ wow: ['mira', ME] });
    expect(withReaction({ wow: ['mira', ME] }, 'wow', ME, false)).toEqual({ wow: ['mira'] });
  });

  it('drops one nobody has any more, and leaves the original alone', () => {
    const before = { fr: [ME], wow: ['mira'] };
    expect(withReaction(before, 'fr', ME, false)).toEqual({ wow: ['mira'] });
    expect(before).toEqual({ fr: [ME], wow: ['mira'] });
  });

  it('knows which are yours, the heart included', () => {
    expect([...given({ loves: [ME, 'dev'], reacts: { fr: [ME], wow: ['dev'] } }, ME)]).toEqual(['love', 'fr']);
    expect(summaryOf({ fr: [ME, 'dev'], wow: ['mira'] }, ME)).toEqual([{ reaction: 'fr', count: 2, mine: true }, { reaction: 'wow', count: 1, mine: false }]);
  });
});
