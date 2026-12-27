import type { Poll } from '@bubble/shared';

import { describeSlot, pollDeadline, reminderText, slotsDeadline, sortedSlots, titleFromDescription, zonedInstant } from '@/events/form';
import { describeWhere, leaders, pollNote, votingOpen } from '@/events/rules';

const poll = (votes: number[], extra: Partial<Poll> = {}) =>
  ({
    closed: false,
    closesAt: null,
    options: votes.map((n, i) => ({ id: `o${i}`, label: `Option ${i}`, votes: n })),
    ...extra,
  }) as Pick<Poll, 'closed' | 'closesAt' | 'options'>;

const NOW = new Date('2030-03-01T12:00:00Z');

describe('plan form helpers', () => {
  it('finds the instant a wall-clock time happens in a zone, across daylight saving', () => {
    expect(zonedInstant('2030-01-15', '18:00', 'America/Los_Angeles').toISOString()).toBe('2030-01-16T02:00:00.000Z');
    expect(zonedInstant('2030-07-15', '18:00', 'America/Los_Angeles').toISOString()).toBe('2030-07-16T01:00:00.000Z');
    expect(zonedInstant('2030-03-10', '09:00', 'America/Los_Angeles').toISOString()).toBe('2030-03-10T16:00:00.000Z');
    expect(zonedInstant('2030-06-01', '18:00', 'UTC').toISOString()).toBe('2030-06-01T18:00:00.000Z');
  });

  it('offers a deadline only when it is in the future and before the earliest date', () => {
    const dates = ['2030-03-20', '2030-03-05'];
    expect(pollDeadline('day-before', dates, '18:00', 'UTC', NOW)?.toISOString()).toBe('2030-03-04T18:00:00.000Z');
    expect(pollDeadline('week', ['2030-03-20'], '18:00', 'UTC', NOW)?.toISOString()).toBe('2030-03-08T12:00:00.000Z');
    expect(pollDeadline('week', dates, '18:00', 'UTC', NOW)).toBeNull();
    expect(pollDeadline('day-before', ['2030-03-02'], '09:00', 'UTC', NOW)).toBeNull();
    expect(pollDeadline('week', [], '18:00', 'UTC', NOW)).toBeNull();
  });

  it('measures the deadline from whichever date starts first when each has its own time', () => {
    const slots = [
      { date: '2030-03-05', time: '20:00' },
      { date: '2030-03-06', time: '09:00' },
    ];
    expect(slotsDeadline('day-before', slots, 'UTC', NOW)?.toISOString()).toBe('2030-03-04T20:00:00.000Z');
    expect(slotsDeadline('day-before', [{ date: '2030-03-02', time: '09:00' }], 'UTC', NOW)).toBeNull();
  });

  it('describes a date with its time and, when set, its length, and keeps them in order', () => {
    expect(describeSlot({ date: '2030-03-05', time: '18:00', duration: '120' })).toBe('Tue, Mar 5 · 6:00 PM · 2 hours');
    expect(describeSlot({ date: '2030-03-05', time: '09:30', duration: 'none' })).toBe('Tue, Mar 5 · 9:30 AM');
    const sorted = sortedSlots([
      { date: '2030-03-06', time: '09:00', duration: 'none' },
      { date: '2030-03-05', time: '20:00', duration: '60' },
    ]);
    expect(sorted.map((s) => s.date)).toEqual(['2030-03-05', '2030-03-06']);
  });

  it('words reminders in whole units', () => {
    expect(reminderText(15)).toBe('15 minutes before');
    expect(reminderText(60)).toBe('1 hour before');
    expect(reminderText(120)).toBe('2 hours before');
    expect(reminderText(1440)).toBe('1 day before');
  });

  it('takes the title from the first line of the description, cut at a word', () => {
    expect(titleFromDescription('  Pizza night at mine.\nBring a topping')).toBe('Pizza night at mine');
    const long = `${'word '.repeat(30)}end`;
    const title = titleFromDescription(long);
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(61);
    expect(titleFromDescription('')).toBe('');
  });
});

describe('plan poll rules', () => {
  it('says where a plan with its place still open is', () => {
    expect(describeWhere({ locationKind: 'in_person', place: null, placeOpen: true })).toBe('Place to be decided');
    expect(describeWhere({ locationKind: 'in_person', place: 'Café', placeOpen: true })).toBe('Café');
    expect(describeWhere({ locationKind: 'online', place: null, placeOpen: false })).toBe('Online');
  });

  it('keeps voting open until the poll is decided or its deadline passes', () => {
    expect(votingOpen(poll([]), NOW)).toBe(true);
    expect(votingOpen(poll([], { closesAt: '2030-03-02T00:00:00Z' }), NOW)).toBe(true);
    expect(votingOpen(poll([], { closesAt: '2030-03-01T12:00:00Z' }), NOW)).toBe(false);
    expect(votingOpen(poll([], { closed: true }), NOW)).toBe(false);
  });

  it('finds the leaders, and none when nobody voted', () => {
    expect(leaders(poll([0, 0]))).toEqual([]);
    expect(leaders(poll([1, 3, 2])).map((o) => o.id)).toEqual(['o1']);
    expect(leaders(poll([2, 2, 1])).map((o) => o.id)).toEqual(['o0', 'o1']);
  });

  it('leaves ties and empty polls to the host once voting has closed', () => {
    const over = '2030-03-01T00:00:00Z';
    expect(pollNote(poll([1, 1], { closesAt: over }), true, NOW)).toMatch(/tie/);
    expect(pollNote(poll([0, 0], { closesAt: over }), true, NOW)).toMatch(/nobody voted/);
    expect(pollNote(poll([2, 1], { closesAt: over }), true, NOW)).toMatch(/Pick the winner/);
    expect(pollNote(poll([1, 1], { closesAt: over }), false, NOW)).toBe('Voting is closed. The host will decide.');
    expect(pollNote(poll([1, 1], { closed: true }), false, NOW)).toBe('Decided.');
    expect(pollNote(poll([1, 1]), false, NOW)).toBeNull();
    expect(pollNote(poll([1, 1], { closesAt: '2030-03-02T00:00:00Z' }), false, NOW)).toMatch(/^Voting closes /);
  });
});
