import { ActionSheetIOS, Alert, ScrollView } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type CatchUpDm, type CatchUpEvent, type CatchUpPost, type EventSummary, type Home, type HomeAction, type Question } from '@bubble/shared';

import Landing from '@/app/(signed-in)/(tabs)/index';
import CatchUp from '@/app/(signed-in)/catch-up';
import { dailyLine } from '@/home/dailyLine';
import { comingUp, actionsHidden, describeAction, inViewerZone, viewerTime, zonedParts } from '@/home/rules';
import { choicesFor, rsvpStatus, whenSoon } from '@/plans/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: { listSundays: jest.fn(), listQuestions: jest.fn(), answerQuestion: jest.fn(), getHome: jest.fn(), notificationCount: jest.fn(), listIntroductions: jest.fn(), respondToIntroduction: jest.fn(), setPin: jest.fn(), reorderPins: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn(), joinWithLink: jest.fn(), listUpcomingPlans: jest.fn(), setRsvp: jest.fn(), listCatchUp: jest.fn(), listBubbleActivity: jest.fn(), setReaction: jest.fn(), addReply: jest.fn(), sendDm: jest.fn() },
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockPush = jest.fn();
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

const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
const pickLabel = (label: string): typeof ActionSheetIOS.showActionSheetWithOptions => (options, callback) => callback(options.options.indexOf(label));
const chooseFrom = (label: string) => {
  sheet.mockImplementationOnce(pickLabel(label));
  fireEvent.press(screen.getByRole('button', { name: 'Add' }));
};
const prompt = jest.spyOn(Alert, 'prompt');
/** Opens the join box from the card and submits this text. */
const joinWith = async (text: string) => {
  prompt.mockImplementationOnce((_title, _message, buttons) => {
    const join = (buttons as { text: string; onPress?(value?: string): void }[]).find((b) => b.text === 'Join');
    join!.onPress!(text);
  });
  await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Join a bubble' })));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.notificationCount.mockResolvedValue(0);
  mockApi.listIntroductions.mockResolvedValue([]);
  mockApi.listUpcomingPlans.mockResolvedValue({ items: [], total: 0, nextCursor: null });
  mockApi.listCatchUp.mockResolvedValue({ items: [], nextCursor: null });
  mockApi.listBubbleActivity.mockResolvedValue([]);
  mockApi.listQuestions.mockResolvedValue([]);
  mockApi.listSundays.mockResolvedValue([]);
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
    expect(new Set(Array.from({ length: 14 }, (_, i) => at(i + 1))).size).toBe(14);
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
    expect(await screen.findByText('Nothing planned yet')).toBeTruthy();
    expect(await screen.findByText('You’re all caught up.')).toBeTruthy();
    expect(screen.queryByText('Invites')).toBeNull();
    expect(screen.queryByText('Needs you')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'See everything' }));
    expect(mockPush).toHaveBeenLastCalledWith('/catch-up');
    fireEvent.press(screen.getByRole('button', { name: 'Create a bubble' }));
    expect(mockPush).toHaveBeenLastCalledWith('/create-bubble');
  });

  it('starts someone with no bubbles off with a bubble or a link', async () => {
    const { bubbles } = mockAccount;
    mockAccount.bubbles = [];
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    expect(await screen.findByText(dailyLine(Date.now()))).toBeTruthy();
    expect(screen.queryByText('Since you left')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Create a bubble' }));
    expect(mockPush).toHaveBeenLastCalledWith('/create-bubble');
    mockAccount.bubbles = bubbles;
  });

  it('keeps what you start inside a bubble behind the plus, and creating or joining on the card', async () => {
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    expect(await screen.findByText(dailyLine(Date.now()))).toBeTruthy();
    chooseFrom('Spill the tea');
    expect(sheet.mock.lastCall![0].options).not.toContain('Create a bubble');
    expect(mockPush).toHaveBeenLastCalledWith('/new-post');
    chooseFrom('Message someone');
    expect(mockPush).toHaveBeenLastCalledWith('/messages/new');
    sheet.mockImplementationOnce(pickLabel('Make a plan')).mockImplementationOnce(pickLabel('Hiking'));
    fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/new-event', params: { bubbleId: B2 } });
    await waitFor(() => expect(mockApi.getHome).toHaveBeenCalled());
  });

  it('keeps prompts off the page', async () => {
    mockApi.getHome.mockResolvedValue(home({ actions: [vote], actionCount: 7 }));
    render(<Landing />);
    expect(await screen.findByText('Nothing planned yet')).toBeTruthy();
    expect(screen.queryByText('Needs you')).toBeNull();
    expect(screen.queryByText(/Vote on the options/)).toBeNull();
  });

  it('shows the next plan, and one tap says you’re in', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event(), event({ id: 'e-2', title: 'Supper', myResponse: 'maybe' })], total: 3, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } } as never);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'I’m in for Brunch' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'yes'));
    expect(await screen.findByText('You’re going')).toBeTruthy();
    expect(screen.getByText('2 going')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^Brunch, .*Book club · The Café/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
    fireEvent.press(screen.getByRole('button', { name: /^Supper, .*, Book club, Maybe$/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: 'e-2' } });
    fireEvent.press(screen.getByRole('button', { name: 'All 3 plans' }));
    expect(mockPush).toHaveBeenLastCalledWith('/plans');
  });

  it('lists a repeating plan once after the card, unless it is all there is', () => {
    const swim = (n: number) => event({ id: `s-${n}`, series: { id: 'swim', frequency: 'weekly', number: n, count: 4 } });
    const mine = [{ id: B1 }];
    expect(comingUp([event(), swim(1), swim(2), event({ id: 'e-9' })], E1, mine).map((e) => e.id)).toEqual(['s-1', 'e-9']);
    expect(comingUp([swim(1), swim(2), swim(3)], 's-1', mine).map((e) => e.id)).toEqual(['s-2', 's-3']);
    expect(comingUp([event({ bubbleId: 'gone' })], undefined, mine)).toEqual([]);
  });

  it('lets you change your mind about a plan', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event({ myResponse: 'yes' })], total: 1, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'no', counts: { yes: 0, maybe: 0, no: 1 } } as never);
    render(<Landing />);
    sheet.mockImplementationOnce(pickLabel('Can’t go'));
    fireEvent.press(await screen.findByRole('button', { name: 'You’re going. Change your answer to Brunch' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'no'));
    expect(await screen.findByText('You’re not going')).toBeTruthy();
    expect(screen.queryByText(/^All /)).toBeNull();
  });

  describe('today’s question', () => {
    const question = (overrides: Partial<Question> = {}): Question => ({
      id: 'q-1', bubbleId: B1, day: '2030-03-01', open: true, kind: 'either', prompt: 'Pick a seat.', author: null,
      options: [{ key: 'a', label: 'Window' }, { key: 'b', label: 'Aisle' }], mine: null, answered: 1, answers: null, ...overrides,
    });
    const answered = question({ mine: 'a', answered: 2, answers: [{ key: 'b', userId: 'u-mary', displayName: 'Mary' }, { key: 'a', userId: 'u-me', displayName: 'Ada' }] });

    it('takes the card when no plan needs you, and shows what everyone said once you answer', async () => {
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listUpcomingPlans.mockResolvedValue({ items: [event({ myResponse: 'yes' })], total: 1, nextCursor: null });
      mockApi.listQuestions.mockResolvedValue([question({ id: 'q-2', bubbleId: B2, prompt: 'Not this one.', answered: 0 }), question()]);
      mockApi.answerQuestion.mockResolvedValue(answered);
      render(<Landing />);
      expect(await screen.findByText('Pick a seat.')).toBeTruthy();
      expect(screen.queryByText('Not this one.')).toBeNull();
      expect(screen.getByText('1 has answered. Answer to see.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^You’re going/ })).toBeNull();
      expect(screen.getByRole('button', { name: /^Brunch, .*, Going$/ })).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Answer Window' })));
      expect(mockApi.answerQuestion).toHaveBeenCalledWith('q-1', 'a');
      expect(screen.getByLabelText('Aisle: Mary')).toBeTruthy();
      expect(screen.getByLabelText('Window: You')).toBeTruthy();
      expect(screen.queryByText('Not this one.')).toBeNull();
    });

    it('waits behind a plan that needs an answer', async () => {
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listUpcomingPlans.mockResolvedValue({ items: [event()], total: 1, nextCursor: null });
      mockApi.listQuestions.mockResolvedValue([question()]);
      render(<Landing />);
      expect(await screen.findByRole('button', { name: 'I’m in for Brunch' })).toBeTruthy();
      expect(screen.queryByText('Pick a seat.')).toBeNull();
    });

    it('says why when an answer doesn’t go through', async () => {
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listQuestions.mockResolvedValue([question()]);
      mockApi.answerQuestion.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
      render(<Landing />);
      fireEvent.press(await screen.findByRole('button', { name: 'Answer Aisle' }));
      expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Answer Aisle' })).toBeTruthy();
    });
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

  it('answers an invitation from the widget with a tick', async () => {
    mockAccount.invitations = [{ id: C1, bubbleName: 'Chess', invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false }];
    mockApi.getHome.mockResolvedValue(home());
    mockApi.acceptInvite.mockResolvedValue(undefined as never);
    render(<Landing />);
    expect(await screen.findByText('Chess')).toBeTruthy();
    expect(screen.getByText('Invited by Grace')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Accept invitation to Chess' }));
    await waitFor(() => expect(mockApi.acceptInvite).toHaveBeenCalledWith({ invitationId: C1 }));
    await waitFor(() => expect(mockRefreshAccount).toHaveBeenCalled());
    mockAccount.invitations = [];
  });

  it('asks for an optional reason before declining and sends it', async () => {
    mockAccount.invitations = [{ id: C1, bubbleName: 'Chess', invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false }];
    mockApi.getHome.mockResolvedValue(home());
    mockApi.declineInvite.mockResolvedValue(undefined);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Decline invitation to Chess' }));
    expect(mockApi.declineInvite).not.toHaveBeenCalled();
    const box = screen.getByLabelText('Reason for declining');
    expect(box.props.maxLength).toBe(144);
    fireEvent.changeText(box, 'Too busy');
    expect(screen.getByText('8/144')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(mockApi.declineInvite).toHaveBeenCalledWith(C1, 'Too busy'));
    mockAccount.invitations = [];
  });

  it('shows five invitations and opens the rest on the invitations page', async () => {
    mockAccount.invitations = Array.from({ length: 7 }, (_, n) => ({ id: `inv-${n}`, bubbleName: `Club ${n}`, invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false }));
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    expect(await screen.findByText('Club 4')).toBeTruthy();
    expect(screen.queryByText('Club 5')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Show all (7)' }));
    expect(mockPush).toHaveBeenLastCalledWith('/invites');
    mockAccount.invitations = [];
  });

  it('joins straight away from a pasted invite link', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.joinWithLink.mockResolvedValue({ bubbleId: B2 });
    render(<Landing />);
    await joinWith('Join us: bubble://invite/' + 'ab'.repeat(32));
    expect(mockApi.joinWithLink).toHaveBeenCalledWith('ab'.repeat(32));
    expect(mockRefreshAccount).toHaveBeenCalled();
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/feed/[id]', params: { id: B2 } });
  });

  it('explains a pasted link that is not an invite and one that has been used', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockApi.getHome.mockResolvedValue(home());
    mockApi.joinWithLink.mockRejectedValue(new BubbleError('invitation_unavailable', 'That invitation link can’t be used.'));
    render(<Landing />);
    await joinWith('hello');
    expect(alert).toHaveBeenLastCalledWith('That isn’t an invite link', expect.any(String));
    expect(mockApi.joinWithLink).not.toHaveBeenCalled();
    await joinWith('cd'.repeat(32));
    expect(alert).toHaveBeenLastCalledWith('Couldn’t join', 'That invitation link can’t be used.');
  });

  it('puts pinned bubbles first in the row, then the latest, and says what you missed', async () => {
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
    expect(await screen.findByRole('button', { name: 'Open Hiking, 14 new' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Open / })[0]).toHaveProp('accessibilityLabel', 'Open Book club');
    expect(screen.getAllByTestId('news', { includeHiddenElements: true })).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: 'Hiking, 14 new. Grace: boots or trainers' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/feed/[id]', params: { id: B2, tab: 'chat' } });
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

  it('keeps invitations usable when Home cannot load', async () => {
    mockAccount.invitations = [{ id: '00000000-0000-4000-8000-00000000c002', bubbleName: 'Chess', invitedBy: null, expiresAt: '2030-01-01T00:00:00Z', fromLink: false }];
    mockApi.getHome.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
    render(<Landing />);
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    expect(screen.getByText('Chess')).toBeTruthy();
    mockAccount.invitations = [];
  });
});
