import { headlines, kindOf, known, listOf, teaFields, thingIn } from './read';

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

describe('teaFields', () => {
  it('uses the title as written, with the words as the body', () => {
    expect(teaFields('  Big news ', 'I got the job')).toEqual({ title: 'Big news', body: 'I got the job' });
    expect(teaFields('Big news', '')).toEqual({ title: 'Big news', body: '' });
  });

  it('turns short words into the title when there is no title', () => {
    expect(teaFields('', ' we broke up ')).toEqual({ title: 'we broke up', body: '' });
  });

  it('takes the loudest line of long words as the title and keeps all of it as the body', () => {
    const text = 'So they called this morning and I got the job!! I start in February and the first round is on me, so everyone come.';
    expect(teaFields('', text)).toEqual({ title: 'I got the job!!', body: text });
  });

  it('cuts a long run of words at a word when no line is short enough', () => {
    const text = `${'long words without any stops '.repeat(5)}`.trim();
    const fields = teaFields('', text)!;
    expect(fields.title.length).toBeLessThanOrEqual(61);
    expect(fields.title.endsWith('…')).toBe(true);
    expect(fields.body).toBe(text);
  });

  it('is null when both boxes are empty', () => {
    expect(teaFields('  ', '\n')).toBeNull();
  });
});
