import { known, listFor, nearly, needsHand, read, split, spotIn } from './read';

const reads = (text: string) => {
  const { offers, spot } = read(text, [], ['Sam', 'Mira']);
  return `${offers.join('+') || 'nothing'}${spot ? `: ${spot.name}` : ''}`;
};

// What it offers for things people really write. A wrong offer is worse than none.
test.each([
  ['I went to din tai fung today', 'rate: Din Tai Fung'],
  ['Finally saw Paddington 2 and I cried', 'rate: Paddington 2'],
  ['finally watched past lives and cried on the train home', 'rate: Past Lives'],
  ['dinner at tia carmen was so good', 'rate: Tia Carmen'],
  ['binged severance all weekend', 'rate: Severance'],
  ['We tried Lucali last night', 'rate: Lucali'],
  ['just finished reading the book Piranesi, wow', 'rate: Piranesi'],
  ['everyone needs to see “Heat” at least once', 'rate: Heat'],
  ['Is din tai fung worth the wait?', 'ask+rate: Din Tai Fung'],
  ['has anyone been to Golden Diner?', 'ask+rate: Golden Diner'],
  ['Does anyone have a ladder I can borrow?', 'ask'],
  ['can someone pick up milk', 'ask'],
  ['looking for a good dentist near the park', 'ask'],
  ['what time does the pool open?', 'ask'],
  ['who wants to go climbing tomorrow', 'plan'],
  ['dumplings at mine friday at 8, bring whatever you want to drink', 'plan'],
  ['so they called this morning and I got the job!! I start in February', 'nothing'],
  ['guess what?', 'nothing'],
  ['we broke up', 'nothing'],
  ['my landlord wants to raise the rent again', 'nothing'],
  ['went to bed at 9 like an adult', 'nothing'],
  ['went to the gym for once', 'nothing'],
  ['I went to work today', 'nothing'],
  ['went to Sam’s last night', 'nothing'],
  ['I saw my mom today', 'nothing'],
  ['I saw Dave at the store', 'nothing'],
  ['tried calling you', 'nothing'],
  ['tried to fix the sink myself', 'nothing'],
  ['I read your message', 'nothing'],
  ['went to st marys for the funeral', 'nothing'],
  ['happy birthday mira!!', 'nothing'],
])('%s: %s', (text, wanted) => expect(reads(text)).toBe(wanted));

test('marks exactly the words it means', () => {
  const text = 'ok so I went to din tai fung today';
  const spot = spotIn(text)!;
  expect(text.slice(spot.at, spot.at + spot.said.length)).toBe('din tai fung');
});

test('files it in a list the bubble has, or has names for a new one', () => {
  expect(listFor('I went to din tai fung today', ['Food', 'Movies'])).toEqual({ list: 'Food', names: [] });
  expect(listFor('I went to din tai fung today', []).list).toBe('');
  expect(listFor('Finally saw Paddington 2', ['Movies & shows']).list).toBe('Movies & shows');
  expect(listFor('Finally saw Paddington 2', ['Food'])).toEqual({ list: '', names: ['Movies & shows', 'Movie nights', 'Movies'] });
  expect(listFor('We tried zorbing', ['Movies'])).toEqual({ list: '', names: [] });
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
