import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type CatchUpItem, type EventSummary, type Home, type HomeAction, type HomeThread } from '@bubble/shared';

import Landing from '@/app/(signed-in)/(tabs)/index';
import { actionsHidden, describeAction, inViewerZone, movePin, threadMeta, threadPreview, viewerTime, zonedParts } from '@/home/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: { getHome: jest.fn(), notificationCount: jest.fn(), listIntroductions: jest.fn(), respondToIntroduction: jest.fn(), setPin: jest.fn(), reorderPins: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn(), joinWithLink: jest.fn(), listUpcomingPlans: jest.fn(), setRsvp: jest.fn(), listCatchUp: jest.fn(), markCatchUpSeen: jest.fn() },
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
type BubbleThread = Extract<HomeThread, { source: 'bubble' }>;
const thread = (body: string, replies = 0): BubbleThread => ({
  source: 'bubble',
  bubbleId: B1,
  bubbleName: 'Book club',
  activityAt: '2030-01-01T00:00:00Z',
  post: {
    id: '00000000-0000-4000-8000-00000000a001', bubbleId: B1, kind: 'update', body, version: 1, authorId: 'u-other', authorName: 'Grace',
    createdAt: '2030-01-01T00:00:00Z', editedAt: null, replyCount: replies, reactions: [], activity: null, attachments: [],
  } as unknown as BubbleThread['post'],
});
const home = (overrides: Partial<Home> = {}): Home => ({ actions: [], actionCount: 0, unreadMessages: 0, pins: [], recent: [], events: [], ...overrides });
const rsvp: HomeAction = { kind: 'rsvp', id: E1, bubbleId: B1, bubbleName: 'Book club', dueAt: '2030-03-02T18:30:00Z', title: 'Brunch', timeZone: 'UTC' };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.notificationCount.mockResolvedValue(0);
  mockApi.listIntroductions.mockResolvedValue([]);
  mockApi.listUpcomingPlans.mockResolvedValue({ items: [], total: 0, nextCursor: null });
  mockApi.listCatchUp.mockResolvedValue({ items: [], nextCursor: null, unread: 0 });
});

const dmThread = (unread: number, lastSenderId = 'u-cara'): Extract<HomeThread, { source: 'dm' }> => ({
  source: 'dm',
  activityAt: '2030-01-02T00:00:00Z',
  thread: {
    id: '00000000-0000-4000-8000-00000000d001',
    other: { userId: 'u-cara', displayName: 'Cara' },
    lastSeq: 3,
    readSeq: 3 - unread,
    unread,
    lastMessageAt: '2030-01-02T00:00:00Z',
    canSend: true,
    blockedByMe: false,
    introduced: false,
    lastMessage: { senderId: lastSenderId, body: 'See you at six', attachmentCount: 0, createdAt: '2030-01-02T00:00:00Z' },
  },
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
    expect(describeAction(rsvp, 'UTC')).toEqual({
      title: 'Say if you’re coming to Brunch',
      detail: 'Book club · Sat, Mar 2 · 6:30 PM',
      href: { pathname: '/event/[eventId]', params: { eventId: E1 } },
    });
    const vote = describeAction({ ...rsvp, kind: 'poll', pollKind: 'date', dueAt: null } as HomeAction, 'UTC');
    expect(vote).toMatchObject({ title: 'Vote on dates for Brunch', detail: 'Book club' });
    expect(describeAction({ kind: 'referral', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null, count: 2 }).title).toBe('2 referrals to review');
    expect(describeAction({ kind: 'referral', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null, count: 1 }).href).toEqual({
      pathname: '/bubble/[id]', params: { id: B1 },
    });
    expect(describeAction({ kind: 'invite', id: B1, bubbleId: B1, bubbleName: 'Book club', dueAt: null }).title).toBe('Invite people to Book club');
    expect(actionsHidden(9, 5)).toBe(4);
    expect(actionsHidden(3, 5)).toBe(0);
  });

  it('moves a pin one place and stops at the ends', () => {
    const pins = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    expect(movePin(pins, 2, -1).map((p) => p.id)).toEqual(['a', 'c', 'b']);
    expect(movePin(pins, 0, -1)).toBe(pins);
    expect(movePin(pins, 2, 1)).toBe(pins);
  });

  it('shortens a long thread and counts its replies', () => {
    expect(threadPreview(thread('x'.repeat(300))).length).toBe(110);
    expect(threadPreview(thread('  Hello\n there '))).toBe('Hello there');
    expect(threadMeta(thread('x', 1))).toBe('Grace · 1 reply');
    expect(threadMeta(thread('x', 3))).toBe('Grace · 3 replies');
    expect(threadMeta(thread('x'))).toBe('Grace');
  });
});

describe('home screen', () => {
  it('lists direct messages with the bubble threads, with their unread count, and opens the conversation', async () => {
    mockApi.getHome.mockResolvedValue(home({ unreadMessages: 2, recent: [dmThread(2), thread('Anyone read it?', 2)] }));
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Cara, 2 unread messages, See you at six' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/messages/[userId]', params: { userId: 'u-cara' } });
    expect(screen.getByRole('button', { name: /Book club, Grace/ })).toBeTruthy();
  });

  it('prefixes your own last message', async () => {
    mockApi.getHome.mockResolvedValue(home({ recent: [dmThread(0, 'u-me')] }));
    render(<Landing />);
    expect(await screen.findByRole('button', { name: 'Cara, Message, You: See you at six' })).toBeTruthy();
  });

  it('shows how many notifications are waiting and opens them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.notificationCount.mockResolvedValue(3);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 3 unread notifications' }));
    expect(mockPush).toHaveBeenLastCalledWith('/notifications');
  });

  it('collapses empty sections and keeps the join and pinned widgets', async () => {
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    await waitFor(() => expect(mockApi.getHome).toHaveBeenCalled());
    expect(screen.queryByText('Needs you')).toBeNull();
    expect(screen.getByText('Pin a bubble from the Bubbles tab and it shows up here.')).toBeTruthy();
    expect(screen.queryByText('Invitations')).toBeNull();
    expect(screen.queryByText('Recent conversations')).toBeNull();
    expect(screen.queryByText('Upcoming plans')).toBeNull();
    expect(screen.getByRole('button', { name: 'New bubble' })).toBeTruthy();
  });

  it('shows prompts and recent threads, and each opens its item', async () => {
    mockApi.getHome.mockResolvedValue(home({ actions: [rsvp], actionCount: 7, recent: [thread('Anyone read it?', 2)] }));
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: /Say if you’re coming to Brunch/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
    expect(screen.getByText('6 more waiting for you.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /Book club, Grace · 2 replies, Anyone read it\?/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/post/[postId]', params: { postId: '00000000-0000-4000-8000-00000000a001' } });
  });

  it('lists upcoming plans with their bubble, answers one in place and opens it', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.listUpcomingPlans.mockResolvedValue({ items: [event()], total: 1, nextCursor: null });
    mockApi.setRsvp.mockResolvedValue({ ...event(), myResponse: 'maybe', counts: { yes: 1, maybe: 1, no: 0 } } as never);
    render(<Landing />);
    expect(await screen.findByText('Upcoming plans')).toBeTruthy();
    expect(screen.getByText('Book club')).toBeTruthy();
    expect(screen.queryByText(/Show all/)).toBeNull();
    fireEvent.press(screen.getByRole('radio', { name: 'Maybe' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(E1, 'maybe'));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Maybe' }).props.accessibilityState.selected).toBe(true));
    fireEvent.press(screen.getByRole('button', { name: /^Brunch, Book club,/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
  });

  it('clears an answer by tapping it again, and shows five with a way to see all of them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    const plans = Array.from({ length: 6 }, (_, n) => event({ id: `00000000-0000-4000-8000-00000000e10${n}`, title: `Plan ${n}`, myResponse: n === 0 ? 'yes' : null }));
    mockApi.listUpcomingPlans.mockResolvedValue({ items: plans.slice(0, 5), total: 6, nextCursor: { at: '2030-03-02T18:30:00Z', id: plans[4]!.id } });
    mockApi.setRsvp.mockResolvedValue({ ...plans[0]!, myResponse: null } as never);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Show all (6)' }));
    expect(mockPush).toHaveBeenLastCalledWith('/plans');
    expect(screen.queryByText('Plan 5')).toBeNull();
    fireEvent.press(screen.getAllByRole('radio', { name: 'Yes' })[0]!);
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(plans[0]!.id, null));
  });

  it('shows the latest things others did, marks the new ones, and opens them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    const base = { at: new Date().toISOString(), bubble: { id: B1, name: 'Book club' }, actor: { userId: 'u-other', displayName: 'Mary' } };
    const items: CatchUpItem[] = [
      { ...base, kind: 'event', id: E1, title: 'Brunch', unread: true },
      { ...base, kind: 'post', id: '00000000-0000-4000-8000-00000000a009', postKind: 'activity', title: 'Pho Bar', activityType: 'ate', unread: false },
    ];
    const next = { at: base.at, id: E1 };
    mockApi.listCatchUp.mockResolvedValue({ items, nextCursor: next, unread: 1 });
    render(<Landing />);
    expect(await screen.findByText('Catch up')).toBeTruthy();
    expect(screen.getByText('1 new item')).toBeTruthy();
    expect(screen.getByText('Mary created an event')).toBeTruthy();
    expect(screen.getByText('Mary posted an activity')).toBeTruthy();
    expect(screen.getByText('Pho Bar')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^New, Mary created an event, Brunch, Book club/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
    fireEvent.press(screen.getByRole('button', { name: /^Mary posted an activity/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/post/[postId]', params: { postId: '00000000-0000-4000-8000-00000000a009' } });
    fireEvent.press(screen.getByRole('button', { name: 'Show all' }));
    expect(mockPush).toHaveBeenLastCalledWith('/catch-up');
    expect(mockApi.markCatchUpSeen).not.toHaveBeenCalled();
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
    fireEvent.press(screen.getByRole('button', { name: 'Join' }));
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
    fireEvent.press(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Paste the invite link you were sent.');
    expect(mockApi.joinWithLink).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText('Invite link'), 'cd'.repeat(32));
    fireEvent.press(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByText('That invitation link can’t be used.')).toBeTruthy();
  });

  it('reorders pins and saves the new order', async () => {
    const pins = [{ id: B1, name: 'Book club' }, { id: B2, name: 'Hiking' }];
    mockApi.getHome.mockResolvedValue(home({ pins }));
    mockApi.reorderPins.mockResolvedValue([pins[1]!, pins[0]!]);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Reorder pinned bubbles' }));
    fireEvent.press(screen.getByRole('button', { name: 'Move Hiking up' }));
    expect(mockApi.reorderPins).toHaveBeenCalledWith([B2, B1]);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Open / })[0]).toHaveProp('accessibilityLabel', 'Open Hiking'));
  });

  it('reloads Home and explains when the pins changed elsewhere', async () => {
    const pins = [{ id: B1, name: 'Book club' }, { id: B2, name: 'Hiking' }];
    mockApi.getHome.mockResolvedValue(home({ pins }));
    mockApi.reorderPins.mockRejectedValue(new BubbleError('version_conflict', 'Your pins changed. Refresh and try again.'));
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Reorder pinned bubbles' }));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Move Hiking up' }));
    });
    expect(await screen.findByText('Your pins changed. Refresh and try again.')).toBeTruthy();
    await waitFor(() => expect(mockApi.getHome).toHaveBeenCalledTimes(2));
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
