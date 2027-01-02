import { ActionSheetIOS, Alert, ScrollView } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type CatchUpDm, type CatchUpEvent, type CatchUpPost, type EventSummary, type Home, type HomeAction } from '@bubble/shared';

import Landing from '@/app/(signed-in)/(tabs)/index';
import CatchUp from '@/app/(signed-in)/catch-up';
import Invites from '@/app/(signed-in)/invites';
import CalendarPage from '@/app/(signed-in)/calendar';
import Plans from '@/app/(signed-in)/plans';
import { DAILY_LINES, dailyLine, hey } from '@/home/dailyLine';
import { actionsHidden, describeAction, inViewerZone, viewerTime, zonedParts } from '@/home/rules';
import { choicesFor, rsvpStatus, whenSoon } from '@/plans/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  media: { signedUrls: jest.fn(() => Promise.resolve({})) },
  api: { listSundays: jest.fn(), getHome: jest.fn(), notificationCount: jest.fn(), listIntroductions: jest.fn(), respondToIntroduction: jest.fn(), setPin: jest.fn(), reorderPins: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn(), joinWithLink: jest.fn(), listUpcomingPlans: jest.fn(), setRsvp: jest.fn(), listCatchUp: jest.fn(), listBubbleActivity: jest.fn(), getFrontCards: jest.fn(), setReaction: jest.fn(), addReply: jest.fn(), sendDm: jest.fn() },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const { ScrollView, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useState } = jest.requireActual<typeof import('react')>('react');
  const useSharedValue = (first: number) => useState(() => ({ get: () => first, set: () => undefined }))[0];
  return {
    __esModule: true, default: { ScrollView, View }, useSharedValue, useAnimatedReaction: jest.fn(), useAnimatedScrollHandler: jest.fn(),
    clamp: (n: number, low: number, high: number) => Math.min(Math.max(n, low), high), useAnimatedStyle: (style: () => object) => style(),
  };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush, replace: mockReplace }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ signOut: jest.fn(), session: { user: { id: 'u-me' } } }) }));
const mockRefreshAccount = jest.fn();
const mockLook = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null };
const mockAccount = {
  email: 'ada@example.test',
  displayName: 'Ada',
  invitations: [] as unknown[],
  bubbles: [
    { id: '00000000-0000-4000-8000-00000000b001', name: 'Book club', description: '', look: mockLook, role: 'admin', members: [{}, {}], invitations: [], referrals: [] },
    { id: '00000000-0000-4000-8000-00000000b002', name: 'Hiking', description: '', look: mockLook, role: 'member', members: [{}], invitations: [], referrals: [] },
  ],
};
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: mockAccount, linkToken: null, problem: null, dismissLink: jest.fn(), refresh: mockRefreshAccount }),
}));

jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }));
const mockApi = jest.mocked(api);
const B1 = '00000000-0000-4000-8000-00000000b001';
const B2 = '00000000-0000-4000-8000-00000000b002';
const C1 = '00000000-0000-4000-8000-00000000c001';
const E1 = '00000000-0000-4000-8000-00000000e001';

const event = (overrides: Partial<EventSummary> = {}): EventSummary => ({
  id: E1,
  bubbleId: B1,
  title: 'Brunch',
  status: 'confirmed',
  startsAt: '2030-03-02T18:30:00Z',
  timeZone: 'UTC',
  localDate: '2030-03-02',
  localTime: '18:30',
  durationMinutes: 120,
  locationKind: 'in_person',
  place: 'The Café',
  placeOpen: false,
  organizerId: 'u-other',
  organizerName: 'Grace',
  series: null,
  myResponse: null,
  counts: { yes: 1, maybe: 0, no: 0 },
  phase: 'planned',
  hosting: false,
  ...overrides,
});
const home = (overrides: Partial<Home> = {}): Home => ({ actions: [], actionCount: 0, unreadMessages: 0, pins: [], recent: [], events: [], ...overrides });
const vote: HomeAction = { kind: 'poll', pollKind: 'choice', id: E1, bubbleId: B1, bubbleName: 'Book club', dueAt: '2030-03-02T18:30:00Z', title: 'Brunch' };

const invited = (over = {}) => ({
  id: C1, bubbleName: 'Chess', invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false,
  bubble: { id: B2, name: 'Chess', look: mockLook }, description: '', members: 3, ...over,
});

const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
const pickLabel = (label: string): typeof ActionSheetIOS.showActionSheetWithOptions => (options, callback) => callback(options.options.indexOf(label));
const prompt = jest.spyOn(Alert, 'prompt');
/** Opens the box for a link from the page where you join, and submits this text. */
const joinWith = async (text: string) => {
  prompt.mockImplementationOnce((_title, _message, buttons) => {
    const join = (buttons as { text: string; onPress?(value?: string): void }[]).find((b) => b.text === 'Join');
    join!.onPress!(text);
  });
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'I have an invite link' })));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.getFrontCards.mockResolvedValue({ latest: [], memories: [] });
  mockApi.notificationCount.mockResolvedValue(0);
  mockApi.listIntroductions.mockResolvedValue([]);
  mockApi.listUpcomingPlans.mockResolvedValue({ items: [], total: 0, nextCursor: null });
  mockApi.listCatchUp.mockResolvedValue({ items: [], nextCursor: null });
  mockApi.listBubbleActivity.mockResolvedValue([]);
});

describe('home rules', () => {
  it('shows an instant in the viewer’s own zone, not the place’s', () => {
    expect(zonedParts('2030-03-02T18:30:00Z', 'America/Los_Angeles')).toEqual({ date: '2030-03-02', time: '10:30' });
    expect(zonedParts('2030-03-03T00:30:00Z', 'Asia/Kolkata')).toEqual({ date: '2030-03-03', time: '06:00' });
    expect(viewerTime('2030-03-02T18:30:00Z', 'UTC')).toBe('Sat, Mar 2 · 6:30 PM');
    expect(inViewerZone(event({ timeZone: 'Asia/Tokyo', localDate: '2030-03-03', localTime: '03:30' }), 'UTC')).toMatchObject({
      localDate: '2030-03-02', localTime: '18:30', timeZone: 'UTC',
    });
    expect(inViewerZone(event({ startsAt: null }), 'UTC').startsAt).toBeNull();
  });

  it('turns each prompt into a line that opens the right item', () => {
    expect(describeAction(vote, 'UTC')).toEqual({
      title: 'Vote on the options for Brunch',
      detail: 'Book club · Sat, Mar 2 · 6:30 PM',
      href: { pathname: '/event/[eventId]', params: { eventId: E1 } },
    });
    expect(describeAction({ ...vote, pollKind: 'date', dueAt: null }, 'UTC')).toMatchObject({ title: 'Vote on dates for Brunch', detail: 'Book club' });
    expect(describeAction({ kind: 'referral', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null, count: 2 }).title).toBe('2 people to let in');
    expect(describeAction({ kind: 'referral', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null, count: 1 }).href).toEqual({
      pathname: '/bubble/[id]', params: { id: B1 },
    });
    expect(describeAction({ kind: 'invite', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null }).title).toBe('Invite people to Book club');
    expect(actionsHidden(9, 5)).toBe(4);
    expect(actionsHidden(3, 5)).toBe(0);
  });

  it('says when a plan is in everyday words', () => {
    const now = new Date(2030, 2, 2, 9);
    expect(whenSoon(event(), now)).toBe('Tonight, 6:30 PM');
    expect(whenSoon(event({ localTime: '11:00' }), now)).toBe('Today, 11:00 AM');
    expect(whenSoon(event({ localDate: '2030-03-03' }), now)).toBe('Tomorrow, 6:30 PM');
    expect(whenSoon(event({ localDate: '2030-03-09' }), now)).toContain('Mar 9');
  });

  it('describes where the member stands on a plan and what they can change it to', () => {
    expect(rsvpStatus('yes')).toMatchObject({ text: 'You’re going', change: 'Change' });
    expect(rsvpStatus('maybe')).toMatchObject({ text: 'You haven’t decided', change: 'Decide' });
    expect(rsvpStatus('no')).toMatchObject({ text: 'You’re not going', change: 'Change to yes', shortcut: 'yes' });
    expect(choicesFor('maybe').map((c) => c.response)).toEqual(['yes', 'no']);
    expect(choicesFor(null)).toHaveLength(3);
  });
});

describe('home screen', () => {
  it('has a new line on the card each day', () => {
    const at = (day: number, hour = 12) => dailyLine(new Date(2030, 0, day, hour).getTime());
    expect(new Set(Array.from({ length: 35 }, (_, i) => at(i + 1))).size).toBe(35);
    // Each line suits its day: 4 January 2030 is a Friday.
    expect(DAILY_LINES[5]).toContain(at(4));
    expect([hey('Sam Lee'), hey('  Mira '), hey(null)]).toEqual(['Hey Sam,', 'Hey Mira,', 'Hey,']);
    expect(at(3, 0)).toBe(at(3, 23));
  });

  it('shows how many notifications are waiting and opens them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.notificationCount.mockResolvedValue(3);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 3 unread notifications' }));
    expect(mockPush).toHaveBeenLastCalledWith('/notifications');
  });

  it('stays calm when there is nothing to show', async () => {
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    expect(await screen.findByText(dailyLine(Date.now()))).toBeTruthy();
    expect(screen.queryByText('Since you left')).toBeNull();
    expect(screen.queryByText('Invites')).toBeNull();
    expect(screen.queryByText('Needs you')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Join a bubble' }));
    expect(mockPush).toHaveBeenLastCalledWith('/invites');
    fireEvent.press(screen.getByRole('button', { name: 'Create a bubble' }));
    expect(mockPush).toHaveBeenLastCalledWith('/create-bubble');
  });

  it('shows the newest thing in any of your bubbles, and opens it there', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.getFrontCards.mockResolvedValue({ memories: [], latest: [{ bubbleId: B1, name: 'Grace', photo: null, score: null, post: { id: C1, kind: 'tea', by: E1, at: new Date().toISOString(), title: 'I got the job!!', body: '', photos: [], thingId: null, tags: [], asks: false, helpers: [], canRemove: false, loves: [], reacts: {}, replies: [], plan: null, flair: null, poll: null } }] });
    render(<Landing />);
    fireEvent.press(await screen.findByText('I got the job!!'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B1, s: 'post', x: C1 } });
  });

  it('brings back an old album when it has been quiet', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.getFrontCards.mockResolvedValue({ latest: [], memories: [{ bubbleId: B1, albumId: E1, title: 'the boat day', at: '2030-08-25T12:00:00Z', photo: 'a/b', people: [{ id: 'u-other', name: 'Theo' }, { id: 'u-me', name: 'Ada' }] }] });
    render(<Landing />);
    fireEvent.press(await screen.findByText('Remember the boat day?'));
    expect(screen.getByText(/You and Theo\./)).toBeTruthy();
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B1, s: 'album', x: E1 } });
  });

  it('starts someone with no bubbles off with a bubble or a link', async () => {
    const { bubbles } = mockAccount;
    mockAccount.bubbles = [];
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    expect(await screen.findByText(dailyLine(Date.now()))).toBeTruthy();
    expect(screen.queryByText('Since you left')).toBeNull();
    expect(screen.queryByText('I got the job!!')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Create a bubble' }));
    expect(mockPush).toHaveBeenLastCalledWith('/create-bubble');
    mockAccount.bubbles = bubbles;
  });

  it('keeps plans and prompts off the page, and plans behind the calendar', async () => {
    mockApi.getHome.mockResolvedValue(home({ actions: [vote], actionCount: 7 }));
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event()], total: 1, nextCursor: null });
    render(<Landing />);
    expect(await screen.findByRole('button', { name: 'Open Book club' })).toBeTruthy();
    expect(screen.queryByText('Brunch')).toBeNull();
    expect(screen.queryByText(/Vote on the options/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Calendar' }));
    expect(mockPush).toHaveBeenLastCalledWith('/calendar');
  });

  it('answers the next plan on its card, and the rest in their rows', async () => {
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event(), event({ id: 'e-2', title: 'Supper' })], total: 2, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } } as never);
    render(<Plans />);
    fireEvent.press(await screen.findByRole('button', { name: 'I’m in for Brunch' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'yes'));
    expect(await screen.findByText('You’re going')).toBeTruthy();
    expect(screen.getByText('2 going')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^Brunch, .*Book club · The Café/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
    fireEvent.press(screen.getByRole('button', { name: /^Supper, Book club, / }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: 'e-2' } });
  });

  it('lets you change your mind about a plan', async () => {
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event({ myResponse: 'yes' })], total: 1, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'no', counts: { yes: 0, maybe: 0, no: 1 } } as never);
    render(<Plans />);
    sheet.mockImplementationOnce(pickLabel('Can’t go'));
    fireEvent.press(await screen.findByRole('button', { name: 'You’re going. Change your answer to Brunch' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'no'));
    expect(await screen.findByText('You’re not going')).toBeTruthy();
  });

  it('puts every plan on the calendar, and answers it there', async () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 2);
    mockApi.listUpcomingPlans.mockResolvedValueOnce({ items: [event({ startsAt: soon.toISOString() })], total: 2, nextCursor: { startsAt: new Date().toISOString(), id: E1 } } as never).mockResolvedValueOnce({ items: [event({ id: 'e-2', title: 'Supper', startsAt: null, localDate: null })], total: 2, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } } as never);
    render(<CalendarPage />);
    expect(await screen.findByText('Still picking a day')).toBeTruthy();
    expect(screen.getByRole('button', { name: /, 1 plan$/, selected: true })).toBeTruthy();
    fireEvent.press(screen.getByText('I’m in'));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'yes'));
    expect(await screen.findByText('You’re in')).toBeTruthy();
  });

  describe('the Catch up feed', () => {
    const at = new Date().toISOString();
    const P1 = '00000000-0000-4000-8000-00000000a001';
    const P2 = '00000000-0000-4000-8000-00000000a002';
    const M1 = '00000000-0000-4000-8000-00000000f001';
    const mary = { userId: 'u-mary', displayName: 'Mary' };
    const post = (id: string, bubbleId: string): CatchUpPost['copies'][number]['post'] => ({
      id, bubbleId, kind: 'update', body: 'Who is in for Friday?', version: 1, authorId: 'u-mary', authorName: 'Mary', createdAt: at,
      editedAt: null, replyCount: 0, reactions: [], activity: null, attachments: [],
    });
    const shared: CatchUpPost = {
      kind: 'post', id: P1, at, mine: false, author: mary,
      copies: [{ bubble: { id: B1, name: 'Book club' }, post: post(P1, B1) }, { bubble: { id: B2, name: 'Hiking' }, post: post(P2, B2) }],
    };
    const brunch: CatchUpEvent = { kind: 'event', id: E1, at, mine: false, author: mary, bubble: { id: B1, name: 'Book club' }, note: 'Bring a friend', event: event() };
    const dm: CatchUpDm = {
      kind: 'dm', id: M1, at, mine: false, author: mary,
      message: { id: M1, threadId: C1, seq: 1, senderId: 'u-mary', senderName: 'Mary', body: 'Psst', createdAt: at, source: null, attachments: [], reactions: [] },
    };

    it('says who posted where, once for a post shared into several bubbles, and just the name for a message', async () => {
      mockApi.listCatchUp.mockResolvedValue({ items: [brunch, shared, dm], nextCursor: null });
      render(<CatchUp />);
      expect(await screen.findByLabelText('Mary to Book club, Hiking')).toBeTruthy();
      expect(screen.getByLabelText('Mary to Book club')).toBeTruthy();
      expect(screen.getByLabelText('Mary')).toBeTruthy();
      expect(screen.getAllByText('Who is in for Friday?')).toHaveLength(1);
      expect(screen.getByText('Bring a friend')).toBeTruthy();
      expect(screen.getByText('Psst')).toBeTruthy();
      expect(screen.getByText('You’re all caught up')).toBeTruthy();
    });

    it('says your own are yours', async () => {
      mockApi.listCatchUp.mockResolvedValue({ items: [{ ...shared, mine: true }], nextCursor: null });
      render(<CatchUp />);
      expect(await screen.findByLabelText('You to Book club, Hiking')).toBeTruthy();
    });

    it('reacts and replies on the bubble picked with the chip', async () => {
      mockApi.listCatchUp.mockResolvedValue({ items: [shared], nextCursor: null });
      mockApi.setReaction.mockResolvedValue([{ reaction: 'love', count: 1, mine: true }]);
      mockApi.addReply.mockResolvedValue({} as never);
      render(<CatchUp />);
      fireEvent.press(await screen.findByRole('button', { name: 'Replying in Book club. Change bubble' }));
      fireEvent.press(screen.getByRole('button', { name: 'Use Hiking' }));
      expect(screen.getByRole('button', { name: 'Replying in Hiking. Change bubble' })).toBeTruthy();

      fireEvent.press(screen.getByRole('button', { name: 'Love' }));
      await waitFor(() => expect(mockApi.setReaction).toHaveBeenCalledWith({ postId: P2 }, 'love', true));
      expect(await screen.findByRole('button', { name: 'Love, 1, you reacted' })).toBeTruthy();

      fireEvent.press(screen.getByRole('button', { name: 'Reply to Mary' }));
      fireEvent.changeText(screen.getByLabelText('Write a reply to Mary'), 'Count me in');
      fireEvent.press(screen.getByRole('button', { name: 'Send reply to Mary' }));
      await waitFor(() => expect(mockApi.addReply).toHaveBeenCalledWith({ postId: P2, parentId: null, body: 'Count me in', requestId: expect.any(String) }));
      expect(await screen.findByRole('button', { name: '1 reply. Open' })).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: '1 reply. Open' }));
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/post/[postId]', params: { postId: P2 } });
    });

    it('reacts to and answers a private message in that conversation', async () => {
      mockApi.listCatchUp.mockResolvedValue({ items: [dm], nextCursor: null });
      mockApi.setReaction.mockResolvedValue([{ reaction: 'laugh', count: 1, mine: true }]);
      mockApi.sendDm.mockResolvedValue({} as never);
      render(<CatchUp />);
      fireEvent.press(await screen.findByRole('button', { name: 'Haha' }));
      await waitFor(() => expect(mockApi.setReaction).toHaveBeenCalledWith({ messageId: M1 }, 'laugh', true));
      fireEvent.press(screen.getByRole('button', { name: 'Reply to Mary' }));
      fireEvent.changeText(screen.getByLabelText('Write a message to Mary'), 'Ha, same');
      fireEvent.press(screen.getByRole('button', { name: 'Send message to Mary' }));
      await waitFor(() => expect(mockApi.sendDm).toHaveBeenCalledWith({ recipientId: 'u-mary', body: 'Ha, same', requestId: expect.any(String) }));
      expect(await screen.findByText('Sent')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Message from Mary: Psst' }));
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/messages/[userId]', params: { userId: 'u-mary' } });
    });

    it('answers a plan in the feed, and sends a plan with no date to vote', async () => {
      const undecided: CatchUpEvent = { ...brunch, id: C1, event: event({ id: C1, title: 'Hike', status: 'proposed', startsAt: null, localDate: null }) };
      mockApi.listCatchUp.mockResolvedValue({ items: [brunch, undecided], nextCursor: null });
      mockApi.setRsvp.mockResolvedValue(event({ myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } }) as never);
      render(<CatchUp />);
      fireEvent.press(await screen.findByRole('button', { name: 'I’m going to Brunch' }));
      await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'yes'));
      expect(await screen.findByText('You’re going')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Hike, needs a date, Book club' }));
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: C1 } });
    });

    it('loads more when the end of the page nears, and only says caught up at the very end', async () => {
      const next = { at, id: P1 };
      mockApi.listCatchUp.mockImplementation(async (options) => (options?.before ? { items: [dm], nextCursor: null } : { items: [shared], nextCursor: next }));
      render(<CatchUp />);
      expect(await screen.findByLabelText('Mary to Book club, Hiking')).toBeTruthy();
      expect(screen.queryByText('You’re all caught up')).toBeNull();
      fireEvent.scroll(screen.UNSAFE_getByType(ScrollView), { nativeEvent: { contentOffset: { y: 500 }, contentSize: { height: 1000 }, layoutMeasurement: { height: 600 } } });
      expect(await screen.findByText('Psst')).toBeTruthy();
      expect(mockApi.listCatchUp).toHaveBeenLastCalledWith({ before: next, limit: 20 });
      expect(screen.getByText('You’re all caught up')).toBeTruthy();
    });

    it('says what to expect when there is nothing yet', async () => {
      render(<CatchUp />);
      expect(await screen.findByText('Tea, plans and messages will show up here.')).toBeTruthy();
      expect(screen.queryByText('You’re all caught up')).toBeNull();
    });
  });

  it('joins straight away from a pasted invite link', async () => {
    mockApi.joinWithLink.mockResolvedValue({ bubbleId: B2 });
    render(<Invites />);
    await joinWith('Join us: bubble://invite/' + 'ab'.repeat(32));
    expect(mockApi.joinWithLink).toHaveBeenCalledWith('ab'.repeat(32));
    expect(mockRefreshAccount).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B2 } });
  });

  it('explains a pasted link that is not an invite and one that has been used', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockApi.joinWithLink.mockRejectedValue(new BubbleError('invitation_unavailable', 'That invitation link can’t be used.'));
    render(<Invites />);
    await joinWith('hello');
    expect(alert).toHaveBeenLastCalledWith('That isn’t an invite link', expect.any(String));
    expect(mockApi.joinWithLink).not.toHaveBeenCalled();
    await joinWith('cd'.repeat(32));
    expect(alert).toHaveBeenLastCalledWith('Couldn’t join', 'That invitation link can’t be used.');
  });

  it('puts pinned bubbles first in the row, then the latest, with a dot on the ones with news', async () => {
    mockApi.getHome.mockResolvedValue(home({ pins: [{ id: B1, name: 'Book club' }] }));
    const actor = { userId: 'u-other', displayName: 'Grace' };
    mockApi.listBubbleActivity.mockResolvedValue([
      { bubbleId: B1, unread: 0, last: null, chat: { unread: 0, last: null } },
      {
        bubbleId: B2,
        unread: 1,
        last: { at: '2030-01-01T00:00:00Z', kind: 'post', postKind: 'update', text: 'Trail is open', mine: false, actor },
        chat: { unread: 13, last: { at: '2030-01-02T00:00:00Z', text: 'boots or trainers', attachmentCount: 0, mine: false, actor } },
      },
    ]);
    render(<Landing />);
    expect(await screen.findByRole('button', { name: 'Open Hiking, 1 new' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Open / })[0]).toHaveProp('accessibilityLabel', 'Open Book club');
    expect(screen.getAllByTestId('news', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('pins a bubble to the front when you hold it, and lets it go again', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.setPin.mockResolvedValueOnce([{ id: B2, name: 'Hiking' }]).mockResolvedValueOnce([]);
    render(<Landing />);
    const order = () => screen.getAllByRole('button', { name: /^Open / }).map((b) => b.props.accessibilityLabel);
    await waitFor(() => expect(order()).toEqual(['Open Book club', 'Open Hiking']));
    await act(async () => {});
    sheet.mockImplementationOnce(pickLabel('Pin to the front'));
    await act(async () => fireEvent(screen.getByRole('button', { name: 'Open Hiking' }), 'longPress'));
    expect(mockApi.setPin).toHaveBeenLastCalledWith(B2, true);
    expect(order()).toEqual(['Open Hiking', 'Open Book club']);
    sheet.mockImplementationOnce(pickLabel('Unpin'));
    await act(async () => fireEvent(screen.getByRole('button', { name: 'Open Hiking' }), 'longPress'));
    expect(mockApi.setPin).toHaveBeenLastCalledWith(B2, false);
    expect(order()).toEqual(['Open Book club', 'Open Hiking']);
  });

  it('shows introductions and answers them with a tick or cross', async () => {
    const person = { userId: 'u-fay', displayName: 'Fay' };
    const intro = { id: '00000000-0000-4000-8000-00000000f001', createdAt: '2030-01-01T00:00:00Z', expiresAt: '2030-01-08T00:00:00Z', why: 'You both sail', introducedBy: { userId: 'u-dan', displayName: 'Dan' }, person };
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listIntroductions.mockResolvedValueOnce([intro]).mockResolvedValue([]);
    mockApi.respondToIntroduction.mockResolvedValue({ id: intro.id, status: 'pending', connected: false });
    render(<Landing />);
    expect(await screen.findByText('Dan thinks you should meet')).toBeTruthy();
    expect(screen.getByText('“You both sail”')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Accept introduction to Fay' }));
    });
    expect(mockApi.respondToIntroduction).toHaveBeenCalledWith(intro.id, true);
    await waitFor(() => expect(screen.queryByText('Dan thinks you should meet')).toBeNull());
  });

  it('counts the invitations waiting on the card, even when Home cannot load', async () => {
    mockAccount.invitations = [invited()];
    mockApi.getHome.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
    render(<Landing />);
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Join a bubble, 1 waiting' }));
    expect(mockPush).toHaveBeenLastCalledWith('/invites');
    mockAccount.invitations = [];
  });

  it('does not list invitations on Home; they wait behind Join a bubble', async () => {
    mockAccount.invitations = [invited({ fromLink: true })];
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    expect(await screen.findByRole('button', { name: 'Join a bubble, 1 waiting' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chess. Invited by Grace' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join Chess' })).toBeNull();
    mockAccount.invitations = [];
  });

  it('lists the invitations waiting, or says there are none', () => {
    const { rerender } = render(<Invites />);
    expect(screen.getByText('No invitations right now.')).toBeTruthy();
    mockAccount.invitations = [invited()];
    rerender(<Invites />);
    fireEvent.press(screen.getByRole('button', { name: 'Chess. Invited by Grace' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/invite-to/[invitationId]', params: { invitationId: C1 } });
    mockAccount.invitations = [];
  });

  it('joins with the tick and declines, after asking, with the cross', async () => {
    mockAccount.invitations = [invited()];
    mockApi.acceptInvite.mockResolvedValue({ bubbleId: B2 } as Awaited<ReturnType<typeof api.acceptInvite>>);
    mockApi.declineInvite.mockResolvedValue(undefined);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Decline')?.onPress?.());
    render(<Invites />);
    fireEvent.press(screen.getByRole('button', { name: 'Decline Chess' }));
    await waitFor(() => expect(mockApi.declineInvite).toHaveBeenCalledWith(C1));
    expect(mockApi.acceptInvite).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Join Chess' }));
    await waitFor(() => expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B2 } }));
    expect(mockApi.acceptInvite).toHaveBeenCalledTimes(1);
    alert.mockRestore();
    mockAccount.invitations = [];
  });
});
