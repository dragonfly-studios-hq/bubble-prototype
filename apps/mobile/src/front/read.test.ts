import { headlines, kindOf, known, listOf, thingIn } from './read';

test.each([
  ['so they called this morning and I got the job!! I start in February', 'tea'],
  ['dumplings at mine friday at 8, bring whatever you want to drink', 'plan'],
  ['who wants to go climbing tomorrow', 'plan'],
  ['finally watched past lives and cried on the train home', 'rec'],
  ['we broke up', 'tea'],
  ['my landlord wants to raise the rent again', 'tea'],
  ['dinner at tia carmen was so good', 'rec'],
])('%s is %s', (text, kind) => expect(kindOf(text)).toBe(kind));

test('finds the thing and its list', () => {
  expect(thingIn('finally watched past lives and cried on the train home')).toBe('Past Lives');
  expect(listOf('finally watched past lives', ['Trips'])).toBe('Movies');
  expect(thingIn('dinner at tia carmen was so good')).toBe('Tia Carmen');
  expect(listOf('dinner at tia carmen was so good', [])).toBe('Places to eat');
});

test('takes headlines from their own words', () => {
  expect(headlines('so they called this morning and I got the job!! I start in February')).toEqual(['I got the job!!', 'I start in February', 'They called this morning']);
});

test('knows what is already on a list, and leaves the list empty when it cannot tell', () => {
  expect(known('finally tried tia carmen last night', [{ title: 'Tía Carmen' }])?.title).toBe('Tía Carmen');
  expect(known('we went out', [{ title: 'Up' }])).toBeUndefined();
  expect(listOf('finally tried zorbing', ['Movies'])).toBe('');
});
