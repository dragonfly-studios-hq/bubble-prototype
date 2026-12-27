import type { Bubble, BubbleActivity } from '@bubble/shared';

import { activityLine, latestOf, newsCount, sectionBubbles, shortAge, sinceYouLeft } from '@/bubbles/rules';

const B1 = '00000000-0000-4000-8000-00000000b001';
const B2 = '00000000-0000-4000-8000-00000000b002';
const B3 = '00000000-0000-4000-8000-00000000b003';
const bubble = (id: string, name: string, role: 'admin' | 'member' = 'member'): Bubble =>
  ({ id, name, description: '', look: { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null }, role, members: [{}, {}], invitations: [], referrals: [] }) as unknown as Bubble;
const list = [bubble(B1, 'Book club', 'admin'), bubble(B2, 'Hiking'), bubble(B3, 'Chess')];

const entry = (bubbleId: string, unread: number, last: BubbleActivity['last']): BubbleActivity => ({ bubbleId, unread, last, chat: { unread: 0, last: null } });
const said = (at: string, text: string, who = 'Mary', mine = false): NonNullable<BubbleActivity['last']> => ({
  at, kind: 'post', postKind: 'update', text, mine, actor: { userId: B1, displayName: who },
});
const byId = (...entries: BubbleActivity[]) => new Map(entries.map((e) => [e.bubbleId, e]));

describe('sectionBubbles', () => {
  it('keeps pinned bubbles in pin order, even with news, and shows each bubble once', () => {
    const activity = byId(entry(B3, 4, said('2026-01-02T10:00:00Z', 'Hi')), entry(B1, 1, said('2026-01-03T10:00:00Z', 'Yo')));
    const { pinned, unread, rest } = sectionBubbles(list, [B3], activity);
    expect(pinned.map((b) => b.name)).toEqual(['Chess']);
    expect(unread.map((b) => b.name)).toEqual(['Book club']);
    expect(rest.map((b) => b.name)).toEqual(['Hiking']);
  });

  it('orders by latest activity, then name, with quiet bubbles last', () => {
    const activity = byId(entry(B2, 0, said('2026-01-05T10:00:00Z', 'Newest')), entry(B3, 0, said('2026-01-04T10:00:00Z', 'Older')));
    expect(sectionBubbles(list, [], activity).rest.map((b) => b.name)).toEqual(['Hiking', 'Chess', 'Book club']);
    expect(sectionBubbles(list, [], new Map()).rest.map((b) => b.name)).toEqual(['Book club', 'Chess', 'Hiking']);
  });

  it('ignores pins for bubbles you are no longer in', () => {
    expect(sectionBubbles(list, ['00000000-0000-4000-8000-00000000b999'], new Map()).pinned).toEqual([]);
  });
});

describe('chat counts as news', () => {
  const talk = (at: string, unread: number, text = 'who’s driving'): BubbleActivity['chat'] => ({
    unread, last: { at, text, attachmentCount: text ? 0 : 1, mine: false, actor: { userId: B1, displayName: 'Mary' } },
  });
  const posted = { ...entry(B2, 1, said('2026-01-02T10:00:00Z', 'Hi')), chat: talk('2026-01-03T10:00:00Z', 4) };

  it('shows whichever came last and where to find it', () => {
    expect(latestOf(posted)).toMatchObject({ line: 'Mary: who’s driving', tab: 'chat' });
    expect(latestOf({ ...posted, chat: talk('2026-01-01T10:00:00Z', 4) })).toMatchObject({ line: 'Mary: Hi', tab: 'posts' });
    expect(latestOf({ ...posted, chat: talk('2026-01-03T10:00:00Z', 1, '') })!.line).toBe('Mary sent a photo or video');
    expect(latestOf(undefined)).toBeNull();
    expect(newsCount(posted)).toBe(5);
  });

  it('gives each bubble with news one line, newest first', () => {
    const activity = byId(posted, entry(B1, 2, said('2026-01-04T10:00:00Z', 'Yo')), entry(B3, 0, said('2026-01-05T10:00:00Z', 'Seen')));
    expect(sinceYouLeft(list, activity).map((n) => [n.bubble.name, n.count])).toEqual([['Book club', 2], ['Hiking', 5]]);
  });
});

describe('activityLine and shortAge', () => {
  it('says who did what', () => {
    expect(activityLine(null)).toBe('Nothing yet');
    expect(activityLine(said('2026-01-01T00:00:00Z', 'Next book picked'))).toBe('Mary: Next book picked');
    expect(activityLine(said('2026-01-01T00:00:00Z', 'On my way', 'Ada', true))).toBe('You: On my way');
    expect(activityLine({ ...said('2026-01-01T00:00:00Z', 'Yoga'), kind: 'event', postKind: null })).toBe('Mary planned Yoga');
    expect(activityLine({ ...said('2026-01-01T00:00:00Z', 'Pho Bar'), postKind: 'activity' })).toBe('Mary shared Pho Bar');
  });

  it('keeps ages short', () => {
    const now = Date.parse('2026-01-10T12:00:00Z');
    const ago = (ms: number) => shortAge(new Date(now - ms).toISOString(), now);
    expect([ago(20_000), ago(5 * 60_000), ago(3 * 3_600_000), ago(2 * 86_400_000)]).toEqual(['now', '5m', '3h', '2d']);
  });
});
