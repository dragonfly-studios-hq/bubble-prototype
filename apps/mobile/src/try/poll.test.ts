import { castVote, cleanOptions, share, votesIn, type PollOption } from './poll';

const poll = (): PollOption[] => [
  { id: 'a', text: 'Dumplings', votes: ['Mira'] },
  { id: 'b', text: 'Pizza', votes: [] },
];

test('keeps what was typed, without blanks or repeats', () => {
  expect(cleanOptions([' Dumplings ', '', 'dumplings', 'Pizza  with  extra', '   '])).toEqual(['Dumplings', 'Pizza with extra']);
});

test('holds no more than six answers', () => {
  expect(cleanOptions(['1', '2', '3', '4', '5', '6', '7', '8'])).toHaveLength(6);
});

test('a vote moves rather than adds', () => {
  const moved = castVote(poll(), 'Mira', 'b');
  expect(moved.map((o) => o.votes)).toEqual([[], ['Mira']]);
  expect(votesIn(moved)).toBe(1);
});

test('pressing your own answer again takes the vote back', () => {
  expect(votesIn(castVote(poll(), 'Mira', 'a'))).toBe(0);
});

test('votes from others stay put', () => {
  expect(castVote(poll(), 'You', 'a').find((o) => o.id === 'a')?.votes).toEqual(['Mira', 'You']);
});

test('bars fill by share, and stay empty with no votes', () => {
  const votes = castVote(poll(), 'You', 'b');
  expect(share(votes, 'a')).toBe(0.5);
  expect(share([{ id: 'a', text: 'x', votes: [] }], 'a')).toBe(0);
});
