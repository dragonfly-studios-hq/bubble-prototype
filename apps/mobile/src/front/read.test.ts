import { known, nearly, needsHand, split } from './read';
import { toReading } from './reading';

jest.mock('@/lib/supabase', () => ({ postReader: { read: jest.fn() } }));

const none = { thing: null, unnamed: '', list: '', names: [], ask: false, plan: false, people: [] };
test('turns the AI’s answer into offers, and marks exactly the words it means', () => {
  const text = 'is din tai fung any good?';
  const got = toReading({ ...none, thing: { said: 'din tai fung', name: 'Din Tai Fung' }, list: 'Food', ask: true }, text);
  expect(got.offers).toEqual(['ask', 'rate']);
  expect(text.slice(got.spot!.at, got.spot!.at + got.spot!.said.length)).toBe('din tai fung');
  expect(got.list).toBe('Food');
});
test('offers only the plan when there is one, and nothing when nothing fits', () => {
  expect(toReading({ ...none, plan: true, ask: true, thing: { said: 'Dune', name: 'Dune' } }, 'Dune friday at 8, who’s in')).toEqual({ offers: ['plan'], spot: null, unnamed: '', list: '', names: [], people: [] });
  expect(toReading(none, 'I got the job').offers).toEqual([]);
  expect(toReading(null, 'I got the job').offers).toEqual([]);
  expect(toReading({ ...none, thing: { said: 'Heat', name: 'Heat' }, names: ['Movies'] }, 'something else')).toEqual({ offers: [], spot: null, unnamed: '', list: '', names: [], people: [] });
});

test('offers a rating for something they had but did not name', () => {
  expect(toReading({ ...none, unnamed: 'movie', list: 'Movies' }, 'I watched a movie')).toEqual({ offers: ['rate'], spot: null, unnamed: 'movie', list: 'Movies', names: [], people: [] });
});
test('mentions a list that is nearly the same', () => {
  expect(nearly('movie', ['Movies'])).toBe('Movies');
  expect(nearly('Where to eat', ['Food'])).toBe('Food');
  expect(nearly('Food', ['Food'])).toBeUndefined();
  expect(nearly('Hot takes', ['Food'])).toBeUndefined();
});

test('knows what is already here, however it is typed', () => {
  expect(known('finally tried tia carmen last night', [{ title: 'Tía Carmen' }])?.title).toBe('Tía Carmen');
  expect(known('we went out', [{ title: 'Up' }])).toBeUndefined();
});

test('tells a favor from a question', () => {
  expect(needsHand('Does anyone have a ladder I can borrow?')).toBe(true);
  expect(needsHand('anyone have recommendations for a dentist?')).toBe(false);
  expect(needsHand('Is din tai fung worth the wait?')).toBe(false);
});

test('puts the first sentence up large and keeps every word', () => {
  expect(split(' I got the job! ')).toEqual({ title: 'I got the job!', body: '' });
  const long = `They called this morning. ${'And then more happened. '.repeat(8)}`.trim();
  expect(split(long).title).toBe('They called this morning.');
  expect(`${split(long).title} ${split(long).body}`).toBe(long);
  const run = 'word '.repeat(60).trim();
  expect(split(run).title.length).toBeLessThanOrEqual(120);
  expect(`${split(run).title} ${split(run).body}`.replace('… …', ' ')).toBe(run);
});
