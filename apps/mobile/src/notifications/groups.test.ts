import type { Notification } from '@bubble/shared';

import { dayHeading, groupNotifications } from './groups';

const now = new Date(2030, 5, 15, 14, 0).getTime();
const at = (daysAgo: number, hour = 9) => new Date(2030, 5, 15 - daysAgo, hour).toISOString();
const note = (id: string, createdAt: string) => ({ id, createdAt }) as Notification;

describe('dayHeading', () => {
  it('names today, yesterday and the week', () => {
    expect(dayHeading(at(0, 1), now)).toBe('Today');
    expect(dayHeading(at(1, 23), now)).toBe('Yesterday');
    expect(dayHeading(at(4), now)).toBe('This week');
  });

  it('falls back to the month, with the year when it is not this one', () => {
    expect(dayHeading(at(20), now)).toBe(new Date(2030, 4, 26).toLocaleString(undefined, { month: 'long' }));
    expect(dayHeading(new Date(2029, 11, 1).toISOString(), now)).toContain('2029');
  });

  it('copes with a date it cannot read', () => {
    expect(dayHeading('not a date', now)).toBe('Earlier');
  });
});

describe('groupNotifications', () => {
  it('puts one heading above each run of the same day group', () => {
    const rows = groupNotifications([note('a', at(0)), note('b', at(0, 2)), note('c', at(1)), note('d', at(30))], now);
    expect(rows.map((row) => (row.type === 'heading' ? `# ${row.label}` : row.id)).slice(0, 5)).toEqual(['# Today', 'a', 'b', '# Yesterday', 'c']);
    expect(rows).toHaveLength(7);
  });

  it('is empty when there is nothing', () => {
    expect(groupNotifications([], now)).toEqual([]);
  });
});
