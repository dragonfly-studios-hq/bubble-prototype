import { ScrollView } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type CatchUpDm, type CatchUpEvent, type CatchUpPost, type EventSummary, type Home, type HomeAction } from '@bubble/shared';

import Landing from '@/app/(signed-in)/(tabs)/index';
import { dailyGreeting } from '@/home/greeting';
import { actionsHidden, describeAction, inViewerZone, pinBadge, rankPins, viewerTime, zonedParts } from '@/home/rules';
import { choicesFor, rsvpStatus } from '@/plans/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: { getHome: jest.fn(), notificationCount: jest.fn(), listIntroductions: jest.fn(), respondToIntroduction: jest.fn(), setPin: jest.fn(), reorderPins: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn(), joinWithLink: jest.fn(), listUpcomingPlans: jest.fn(), setRsvp: jest.fn(), listCatchUp: jest.fn(), listBubbleActivity: jest.fn(), setReaction: jest.fn(), addReply: jest.fn(), sendDm: jest.fn() },
}));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockPush = jest.fn();
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ signOut: jest.fn() }) }));
const mockRefreshAccount = jest.fn();
const mockAccount = {
  email: 'ada@example.test',
  displayName: 'Ada',
  invitations: [] as unknown[],
  bubbles: [
    { id: '00000000-0000-4000-8000-00000000b001', name: 'Book club', description: '', role: 'admin', members: [{}, {}], invitations: [], referrals: [] },
    { id: '00000000-0000-4000-8000-00000000b002', name: 'Hiking', description: '', role: 'member', members: [{}], invitations: [], referrals: [] },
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
  organizerId: 'u-other',
  organizerName: 'Grace',
  series: null,
  myResponse: null,
  counts: { yes: 1, maybe: 0, no: 0 },
  ...overrides,
});
const home = (overrides: Partial<Home> = {}): Home => ({ actions: [], actionCount: 0, unreadMessages: 0, pins: [], recent: [], events: [], ...overrides });
const vote: HomeAction = { kind: 'poll', pollKind: 'choice', id: E1, bubbleId: B1, bubbleName: 'Book club', dueAt: '2030-03-02T18:30:00Z', title: 'Brunch' };

beforeEach(() => {
  jest.clearAllMocks();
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
    expect(describeAction({ kind: 'referral', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null, count: 2 }).title).toBe('2 referrals to review');
    expect(describeAction({ kind: 'referral', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null, count: 1 }).href).toEqual({
      pathname: '/bubble/[id]', params: { id: B1 },
    });
    expect(describeAction({ kind: 'invite', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null }).title).toBe('Invite people to Book club');
    expect(actionsHidden(9, 5)).toBe(4);
    expect(actionsHidden(3, 5)).toBe(0);
  });

  it('puts the pinned bubble with the latest activity first and caps the badge at 9+', () => {
    const pins = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'd', name: 'D' }];
    const last = (at: string) => ({ at, kind: 'post', postKind: 'update', text: '', mine: false, actor: { userId: 'u', displayName: 'U' } });
    const activity = new Map([
      ['a', { bubbleId: 'a', unread: 2, last: last('2030-01-01T00:00:00Z') }],
      ['c', { bubbleId: 'c', unread: 12, last: last('2030-01-02T00:00:00Z') }],
    ] as never) as unknown as Parameters<typeof rankPins>[1];
    expect(rankPins(pins, activity)).toEqual([
      { id: 'c', name: 'C', unread: 12 },
      { id: 'a', name: 'A', unread: 2 },
      { id: 'b', name: 'B', unread: 0 },
      { id: 'd', name: 'D', unread: 0 },
    ]);
    expect([pinBadge(1), pinBadge(9), pinBadge(10), pinBadge(120)]).toEqual(['1', '9', '9+', '9+']);
  });

  it('says one thing a day, in the member’s own day', () => {
    const morning = dailyGreeting('Ada', new Date(2030, 2, 2, 8));
    expect(morning.hello).toBe('Hi Ada,');
    expect(dailyGreeting('Ada', new Date(2030, 2, 2, 23)).line).toBe(morning.line);
    expect(dailyGreeting('Ada', new Date(2030, 2, 3, 8)).line).not.toBe(morning.line);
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
  it('shows how many notifications are waiting and opens them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.notificationCount.mockResolvedValue(3);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 3 unread notifications' }));
    expect(mockPush).toHaveBeenLastCalledWith('/notifications');
  });

  it('greets the member and keeps calm empty states', async () => {
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    await waitFor(() => expect(mockApi.getHome).toHaveBeenCalled());
    expect(screen.getByText('Hi Ada,')).toBeTruthy();
    expect(screen.getByText('No pending invites')).toBeTruthy();
    expect(screen.getByText('Pin a bubble from the Bubbles tab and it shows up here.')).toBeTruthy();
    expect(screen.getByText('Nothing planned yet.')).toBeTruthy();
    expect(screen.queryByText('Needs you')).toBeNull();
    expect(screen.queryByText('Recent conversations')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Create a bubble' }));
    expect(mockPush).toHaveBeenLastCalledWith('/create-bubble');
  });

  it('posts straight to a lone bubble, or asks which bubble when there are several', async () => {
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Post an update' }));
    expect(mockPush).toHaveBeenLastCalledWith('/compose');
  });

  it('shows prompts, and each opens its item', async () => {
    mockApi.getHome.mockResolvedValue(home({ actions: [vote], actionCount: 7 }));
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: /Vote on the options for Brunch/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
    expect(screen.getByText('6 more waiting for you.')).toBeTruthy();
  });

  it('shows where you stand on a plan and lets you change your mind in one tap', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event({ myResponse: 'no' })], total: 1, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } } as never);
    render(<Landing />);
    expect(await screen.findByText('Upcoming plans')).toBeTruthy();
    expect(screen.getByText('Book club · The Café')).toBeTruthy();
    expect(screen.getByText('😕 You’re not going')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Change to yes for Brunch' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'yes'));
    expect(await screen.findByText('🎉 You’re going')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^Brunch, Book club,/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
  });

  it('asks an unanswered plan, and offers Decide when you said maybe', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event()], total: 1, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'maybe', counts: { yes: 1, maybe: 1, no: 0 } } as never);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Maybe to Brunch' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'maybe'));
    expect(await screen.findByText('🤔 You haven’t decided')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Maybe to Brunch' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Decide for Brunch' }));
    expect(screen.getByRole('button', { name: 'I’m going to Brunch' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Maybe to Brunch' })).toBeNull();
  });

  it('shows five plans with a way to see all of them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    const plans = Array.from({ length: 6 }, (_, n) => event({ id: `00000000-0000-4000-8000-00000000e10${n}`, title: `Plan ${n}`, myResponse: 'yes' }));
    mockApi.listUpcomingPlans.mockResolvedValue({ items: plans.slice(0, 5), total: 6, nextCursor: { at: '2030-03-02T18:30:00Z', id: plans[4]!.id } });
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Show all (6)' }));
    expect(mockPush).toHaveBeenLastCalledWith('/plans');
    expect(screen.queryByText('Plan 5')).toBeNull();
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
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listCatchUp.mockResolvedValue({ items: [brunch, shared, dm], nextCursor: null });
      render(<Landing />);
      expect(await screen.findByLabelText('Mary to Book club, Hiking')).toBeTruthy();
      expect(screen.getByLabelText('Mary to Book club')).toBeTruthy();
      expect(screen.getByLabelText('Mary')).toBeTruthy();
      expect(screen.getAllByText('Who is in for Friday?')).toHaveLength(1);
      expect(screen.getByText('Bring a friend')).toBeTruthy();
      expect(screen.getByText('Psst')).toBeTruthy();
      expect(screen.getByText('You’re all caught up')).toBeTruthy();
    });

    it('says your own are yours', async () => {
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listCatchUp.mockResolvedValue({ items: [{ ...shared, mine: true }], nextCursor: null });
      render(<Landing />);
      expect(await screen.findByLabelText('You to Book club, Hiking')).toBeTruthy();
    });

    it('reacts and replies on the bubble picked with the chip', async () => {
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listCatchUp.mockResolvedValue({ items: [shared], nextCursor: null });
      mockApi.setReaction.mockResolvedValue([{ reaction: 'love', count: 1, mine: true }]);
      mockApi.addReply.mockResolvedValue({} as never);
      render(<Landing />);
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
      mockApi.getHome.mockResolvedValue(home());
      mockApi.listCatchUp.mockResolvedValue({ items: [dm], nextCursor: null });
      mockApi.setReaction.mockResolvedValue([{ reaction: 'laugh', count: 1, mine: true }]);
      mockApi.sendDm.mockResolvedValue({} as never);
      render(<Landing />);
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
      mockApi.getHome.mockResolvedValue(home());
      const undecided: CatchUpEvent = { ...brunch, id: C1, event: event({ id: C1, title: 'Hike', status: 'proposed', startsAt: null, localDate: null }) };
      mockApi.listCatchUp.mockResolvedValue({ items: [brunch, undecided], nextCursor: null });
      mockApi.setRsvp.mockResolvedValue(event({ myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } }) as never);
      render(<Landing />);
      fireEvent.press(await screen.findByRole('button', { name: 'I’m going to Brunch' }));
      await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'yes'));
      expect(await screen.findByText('🎉 You’re going')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Hike, needs a date, Book club' }));
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: C1 } });
    });

    it('loads more when the end of the page nears, and only says caught up at the very end', async () => {
      mockApi.getHome.mockResolvedValue(home());
      const next = { at, id: P1 };
      mockApi.listCatchUp.mockImplementation(async (options) => (options?.before ? { items: [dm], nextCursor: null } : { items: [shared], nextCursor: next }));
      render(<Landing />);
      expect(await screen.findByLabelText('Mary to Book club, Hiking')).toBeTruthy();
      expect(screen.queryByText('You’re all caught up')).toBeNull();
      fireEvent.scroll(screen.UNSAFE_getByType(ScrollView), { nativeEvent: { contentOffset: { y: 500 }, contentSize: { height: 1000 }, layoutMeasurement: { height: 600 } } });
      expect(await screen.findByText('Psst')).toBeTruthy();
      expect(mockApi.listCatchUp).toHaveBeenLastCalledWith({ before: next, limit: 20 });
      expect(screen.getByText('You’re all caught up')).toBeTruthy();
    });

    it('says what to expect when there is nothing yet', async () => {
      mockApi.getHome.mockResolvedValue(home());
      render(<Landing />);
      expect(await screen.findByText('Posts, plans and messages will show up here.')).toBeTruthy();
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
    fireEvent.press(await screen.findByRole('button', { name: 'Join a bubble' }));
    fireEvent.changeText(screen.getByLabelText('Invite link'), 'Join us: bubble://invite/' + 'ab'.repeat(32));
    fireEvent.press(screen.getByRole('button', { name: 'Join with this link' }));
    await waitFor(() => expect(mockApi.joinWithLink).toHaveBeenCalledWith('ab'.repeat(32)));
    await waitFor(() => expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/feed/[id]', params: { id: B2 } }));
    expect(mockRefreshAccount).toHaveBeenCalled();
  });

  it('explains a pasted link that is not an invite and one that has been used', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.joinWithLink.mockRejectedValue(new BubbleError('invitation_unavailable', 'That invitation link can’t be used.'));
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Join a bubble' }));
    fireEvent.changeText(screen.getByLabelText('Invite link'), 'hello');
    fireEvent.press(screen.getByRole('button', { name: 'Join with this link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Paste the invite link you were sent.');
    expect(mockApi.joinWithLink).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText('Invite link'), 'cd'.repeat(32));
    fireEvent.press(screen.getByRole('button', { name: 'Join with this link' }));
    expect(await screen.findByText('That invitation link can’t be used.')).toBeTruthy();
  });

  it('lists pinned bubbles by latest activity with how many are new', async () => {
    const pins = [{ id: B1, name: 'Book club' }, { id: B2, name: 'Hiking' }];
    mockApi.getHome.mockResolvedValue(home({ pins }));
    const last = (at: string) => ({ at, kind: 'post' as const, postKind: 'update' as const, text: 'Hi', mine: false, actor: { userId: 'u-other', displayName: 'Grace' } });
    mockApi.listBubbleActivity.mockResolvedValue([
      { bubbleId: B1, unread: 0, last: last('2030-01-01T00:00:00Z') },
      { bubbleId: B2, unread: 14, last: last('2030-01-02T00:00:00Z') },
    ]);
    render(<Landing />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Open / })[0]).toHaveProp('accessibilityLabel', 'Open Hiking, 14 new'));
    expect(screen.getByText('9+')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Open / })[1]).toHaveProp('accessibilityLabel', 'Open Book club');
    fireEvent.press(screen.getByRole('button', { name: 'Open Hiking, 14 new' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/feed/[id]', params: { id: B2 } });
  });

  it('shows introductions and answers them with a tick or cross', async () => {
    const person = { userId: 'u-fay', displayName: 'Fay' };
    const intro = { id: '00000000-0000-4000-8000-00000000f001', createdAt: '2030-01-01T00:00:00Z', expiresAt: '2030-01-08T00:00:00Z', introducedBy: { userId: 'u-dan', displayName: 'Dan' }, person };
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listIntroductions.mockResolvedValueOnce([intro]).mockResolvedValue([]);
    mockApi.respondToIntroduction.mockResolvedValue({ id: intro.id, status: 'pending', connected: false });
    render(<Landing />);
    expect(await screen.findByText('Introduced by Dan')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Accept introduction to Fay' }));
    });
    expect(mockApi.respondToIntroduction).toHaveBeenCalledWith(intro.id, true);
    await waitFor(() => expect(screen.queryByText('Introduced by Dan')).toBeNull());
  });

  it('keeps invitations usable when Home cannot load', async () => {
    mockAccount.invitations = [{ id: '00000000-0000-4000-8000-00000000c002', bubbleName: 'Chess', invitedBy: null, expiresAt: '2030-01-01T00:00:00Z', fromLink: false }];
    mockApi.getHome.mockRejectedValue(new BubbleError('network', 'Could not reach Bubble.'));
    render(<Landing />);
    expect(await screen.findByText('Could not reach Bubble.')).toBeTruthy();
    expect(screen.getByText('Chess')).toBeTruthy();
    mockAccount.invitations = [];
  });
});
