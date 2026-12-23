import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type EventSummary, type Home, type HomeAction, type HomeThread } from '@bubble/shared';

import Landing from '@/app/(signed-in)/index';
import { actionsHidden, describeAction, inViewerZone, movePin, threadMeta, threadPreview, viewerTime, zonedParts } from '@/home/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: { getHome: jest.fn(), notificationCount: jest.fn(), setPin: jest.fn(), reorderPins: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn() },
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
    fireEvent.press(screen.getByRole('button', { name: 'Messages, 2 unread messages' }));
    expect(mockPush).toHaveBeenLastCalledWith('/messages');
  });

  it('prefixes your own last message and keeps the Messages entry when nothing is unread', async () => {
    mockApi.getHome.mockResolvedValue(home({ recent: [dmThread(0, 'u-me')] }));
    render(<Landing />);
    expect(await screen.findByRole('button', { name: 'Cara, Message, You: See you at six' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Messages' })).toBeTruthy();
  });

  it('shows how many notifications are waiting and opens them', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.notificationCount.mockResolvedValue(3);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Notifications, 3 unread notifications' }));
    expect(mockPush).toHaveBeenLastCalledWith('/notifications');
  });

  it('collapses empty sections and still offers to create a bubble', async () => {
    mockApi.getHome.mockResolvedValue(home());
    render(<Landing />);
    await waitFor(() => expect(mockApi.getHome).toHaveBeenCalled());
    expect(screen.queryByText('Needs you')).toBeNull();
    expect(screen.queryByText('Pinned')).toBeNull();
    expect(screen.queryByText('Recent conversations')).toBeNull();
    expect(screen.queryByText('Coming up')).toBeNull();
    expect(screen.getByText('Your bubbles')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create a bubble' })).toBeTruthy();
  });

  it('shows prompts, recent threads and events, and each opens its item', async () => {
    mockApi.getHome.mockResolvedValue(home({ actions: [rsvp], actionCount: 7, recent: [thread('Anyone read it?', 2)], events: [event()] }));
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: /Say if you’re coming to Brunch/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
    expect(screen.getByText('6 more waiting for you.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /Book club, Grace · 2 replies, Anyone read it\?/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/post/[postId]', params: { postId: '00000000-0000-4000-8000-00000000a001' } });
    expect(screen.getByText('Coming up')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^Brunch,/ }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[eventId]', params: { eventId: E1 } });
  });

  it('answers an invitation in place', async () => {
    mockApi.getHome.mockResolvedValue(
      home({ actions: [{ kind: 'invitation', id: '00000000-0000-4000-8000-00000000c001', bubbleId: null, bubbleName: 'Chess', dueAt: '2030-01-01T00:00:00Z', invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false }], actionCount: 1 }),
    );
    mockApi.acceptInvite.mockResolvedValue(undefined as never);
    render(<Landing />);
    expect(await screen.findByText('Invitation to Chess')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(mockApi.acceptInvite).toHaveBeenCalledWith({ invitationId: '00000000-0000-4000-8000-00000000c001' }));
    await waitFor(() => expect(mockRefreshAccount).toHaveBeenCalled());
  });

  it('pins a bubble and shows it in the pinned list', async () => {
    mockApi.getHome.mockResolvedValue(home());
    mockApi.setPin.mockResolvedValue([{ id: B2, name: 'Hiking' }]);
    render(<Landing />);
    fireEvent.press(await screen.findByRole('button', { name: 'Pin Hiking' }));
    expect(mockApi.setPin).toHaveBeenCalledWith(B2, true);
    expect(await screen.findByRole('button', { name: 'Open Hiking' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Unpin Hiking' })).toBeTruthy();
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

  it('keeps the bubbles and invitations usable when Home cannot load', async () => {
    mockAccount.invitations = [{ id: '00000000-0000-4000-8000-00000000c002', bubbleName: 'Chess', invitedBy: null, expiresAt: '2030-01-01T00:00:00Z', fromLink: false }];
    mockApi.getHome.mockRejectedValue(new BubbleError('network', 'Could not reach Bubble.'));
    render(<Landing />);
    expect(await screen.findByText('Could not reach Bubble.')).toBeTruthy();
    expect(screen.getByText('Invitation to Chess')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Book club' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pin Hiking' })).toBeNull();
    mockAccount.invitations = [];
  });
});
