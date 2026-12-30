import { cleanPlaces, cleanSlots, coverIdeas, lookKey, lookOf, planPolls, remindAt, reminderWord, slotWord } from './plan';

describe('cleanSlots', () => {
  it('sorts by time and drops repeats', () => {
    const out = cleanSlots([{ date: '2030-05-03', time: '19:00' }, { date: '2030-05-02', time: '20:00' }, { date: '2030-05-03', time: '19:00' }]);
    expect(out).toEqual([{ date: '2030-05-02', time: '20:00' }, { date: '2030-05-03', time: '19:00' }]);
  });
  it('keeps at most five', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ date: `2030-05-0${i + 1}`, time: '19:00' }));
    expect(cleanSlots(many)).toHaveLength(5);
  });
});

describe('cleanPlaces', () => {
  it('drops blanks and repeats whatever the case', () => {
    expect(cleanPlaces([' Beit  Rima ', '', 'beit rima', 'The park'])).toEqual(['Beit Rima', 'The park']);
  });
});

describe('planPolls', () => {
  const one = [{ date: '2030-05-03', time: '19:00' }];
  const two = [...one, { date: '2030-05-04', time: '13:30' }];
  it('asks nothing for one time and one place', () => expect(planPolls('Dinner', one, ['A'])).toEqual([]));
  it('asks when for several times', () => {
    expect(planPolls('Dinner', two, ['A'])).toEqual([{ question: 'When works for Dinner?', answers: [slotWord(two[0]!), slotWord(two[1]!)] }]);
  });
  it('asks where for several places', () => {
    expect(planPolls('Dinner', one, ['A', 'B'])).toEqual([{ question: 'Where for Dinner?', answers: ['A', 'B'] }]);
  });
  it('asks both when both vary', () => expect(planPolls('Dinner', two, ['A', 'B'])).toHaveLength(2));
});

describe('coverIdeas', () => {
  it('gives three looks that fit the plan first', () => {
    const looks = coverIdeas('dinner at my place');
    expect(looks).toHaveLength(3);
    expect(looks[0]!.key).toBe('table');
  });
  it('still gives three when nothing is recognised', () => expect(coverIdeas('hmm')).toHaveLength(3));
  it('round-trips through the stored key', () => {
    const look = coverIdeas('movie night')[0]!;
    expect(lookOf(lookKey(look))).toEqual(look);
    expect(lookOf('some-photo-id')).toBeNull();
  });
});

describe('remindAt', () => {
  const now = new Date(2030, 4, 1, 12, 0, 0);
  it('is the start less the hours', () => {
    expect(remindAt({ date: '2030-05-03', time: '19:00' }, 24, now)).toEqual(new Date(2030, 4, 2, 19, 0, 0));
  });
  it('is null once that time has passed', () => expect(remindAt({ date: '2030-05-01', time: '13:00' }, 6, now)).toBeNull());
});

it('words reminders', () => {
  expect([reminderWord(1), reminderWord(2), reminderWord(24), reminderWord(48)]).toEqual(['1 hour', '2 hours', '1 day', '2 days']);
});
