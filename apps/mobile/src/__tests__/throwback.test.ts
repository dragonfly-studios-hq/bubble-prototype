import { howLong, throwbackFor } from '@/front/throwback';
import type { Data } from '@/front/store';

const DAY = 86_400_000;
const now = new Date('2027-03-10T12:00:00Z').getTime();
const data = (over: Partial<Data> = {}): Data => ({ posts: [], items: [], albums: [], members: [], lines: [], ...over });
const line = (id: string, text: string, days: number) => ({ id, text, by: null, story: '', at: now - days * DAY });

describe('howLong', () => {
  it('says it in whole days, weeks, months and years', () => {
    expect(howLong(now - 3 * DAY, now)).toBe('3 days ago');
    expect(howLong(now - 15 * DAY, now)).toBe('2 weeks ago');
    expect(howLong(now - 92 * DAY, now)).toBe('3 months ago');
    expect(howLong(now - 400 * DAY, now)).toBe('a year ago');
    expect(howLong(now - 800 * DAY, now)).toBe('2 years ago');
  });
});

describe('throwbackFor', () => {
  it('has nothing when everything is recent', () => {
    expect(throwbackFor(data({ lines: [line('a', 'Went fishing', 5)] }), now)).toBeNull();
  });

  it('picks one line the whole day, whenever it is asked', () => {
    const lines = [line('a', 'Went fishing', 60), line('b', 'Lost at trivia', 120), line('c', 'Tahoe', 200)];
    const first = throwbackFor(data({ lines }), now);
    expect(first).not.toBeNull();
    expect(throwbackFor(data({ lines }), now + 3_600_000)?.id).toBe(first!.id);
  });

  it('prefers what happened a round number of months ago today', () => {
    const at = new Date('2026-12-10T12:00:00Z').getTime();
    const lines = [line('a', 'Went fishing', 60), { ...line('z', 'Fishing trip', 0), at }];
    expect(throwbackFor(data({ lines }), now)?.id).toBe('z');
  });

  it('brings back an album with photos in it, and skips an empty one', () => {
    const photo = { id: 'p', path: 'x/y.jpg', contentType: 'image/jpeg', by: 'me', at: now - 90 * DAY } as never;
    const albums = [
      { id: 'empty', title: 'Nothing', at: now - 90 * DAY, canRename: true, photos: [] },
      { id: 'full', title: 'Fishing trip', at: now - 90 * DAY, canRename: true, photos: [photo] },
    ];
    expect(throwbackFor(data({ albums }), now)).toMatchObject({ id: 'full', kind: 'album', text: 'Fishing trip', photo: 'x/y.jpg' });
  });
});
