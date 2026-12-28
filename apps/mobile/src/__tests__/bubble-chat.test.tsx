import { Modal } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Post } from '@bubble/shared';

import Feed from '@/app/(signed-in)/feed/[id]';
import { ChatComposer } from '@/feed/ChatComposer';
import { dayLabel, startsDay } from '@/feed/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: {
    listFeed: jest.fn(),
    createPost: jest.fn(),
    markBubbleSeen: jest.fn(),
    setReaction: jest.fn(),
  },
  media: { signedUrls: jest.fn().mockResolvedValue({}) },
}));
const mockApi = jest.mocked(api);

const mockPush = jest.fn();
let mockHeader: { headerTitle?: () => React.ReactElement; headerRight?: () => React.ReactElement } = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush, back: jest.fn() }),
    useLocalSearchParams: () => ({ id: 'b-1' }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
    Redirect: () => null,
    Stack: { Screen: ({ options }: { options: typeof mockHeader }) => ((mockHeader = options), null) },
  };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }));
jest.mock('@/live/LiveProvider', () => ({ useLive: () => undefined }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: { bubbles: [{ id: 'b-1', name: 'Book Club', role: 'member' }] }, refresh: jest.fn() }),
}));

const post = (id: string, createdAt: string, overrides: Partial<Post> = {}): Post => ({
  id,
  bubbleId: 'b-1',
  kind: 'update',
  body: `Message ${id}`,
  version: 1,
  authorId: 'u-other',
  authorName: 'Grace',
  createdAt,
  editedAt: null,
  replyCount: 0,
  reactions: [],
  activity: null,
  attachments: [],
  ...overrides,
});
const at = (daysAgo: number, hour = 12) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

describe('day separators', () => {
  const now = new Date(2026, 5, 15, 14, 0).getTime();

  it('names recent days and dates older ones', () => {
    expect(dayLabel(new Date(2026, 5, 15, 1).toISOString(), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 5, 14, 23).toISOString(), now)).toBe('Yesterday');
    expect(dayLabel(new Date(2026, 5, 11, 9).toISOString(), now)).toBe(new Date(2026, 5, 11).toLocaleDateString(undefined, { weekday: 'long' }));
    expect(dayLabel(new Date(2026, 2, 3).toISOString(), now)).toBe(new Date(2026, 2, 3).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
    expect(dayLabel(new Date(2025, 2, 3).toISOString(), now)).toContain('2025');
  });

  it('starts a day at the earliest message of that day, in a newest-first list', () => {
    const items = [{ createdAt: at(0, 15) }, { createdAt: at(0, 9) }, { createdAt: at(1, 20) }];
    expect(items.map((_, i) => startsDay(items, i))).toEqual([false, true, true]);
  });
});

describe('bubble screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.markBubbleSeen.mockResolvedValue(undefined as never);
  });

  it('shows messages under date labels, with the bubble name opening info', async () => {
    mockApi.listFeed.mockResolvedValue({ items: [post('p-2', at(0)), post('p-1', at(1))], nextCursor: null });
    render(<Feed />);
    expect(await screen.findByText('Message p-2')).toBeTruthy();
    expect(screen.getByText('Message p-1')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /info$/i })).toBeNull();

    render(mockHeader.headerTitle!());
    fireEvent.press(screen.getByRole('button', { name: /^Book Club\. Bubble info/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/bubble/[id]', params: { id: 'b-1' } });
  });

  it('opens a message’s thread', async () => {
    mockApi.listFeed.mockResolvedValue({ items: [post('p-1', at(0))], nextCursor: null });
    render(<Feed />);
    fireEvent.press(await screen.findByText('Message p-1'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/post/[postId]', params: { postId: 'p-1' } });
  });

  it('shows a plan as a card that opens the plan, not the thread', async () => {
    const plan = {
      id: 'e-1',
      bubbleId: 'b-1',
      title: 'Pizza night',
      status: 'proposed' as const,
      startsAt: null,
      timeZone: 'UTC',
      localDate: null,
      localTime: '18:30',
      durationMinutes: null,
      locationKind: 'in_person' as const,
      place: null,
      placeOpen: true,
      organizerId: 'u-other',
      organizerName: 'Grace',
      series: null,
      myResponse: null,
      counts: { yes: 0, maybe: 0, no: 0 },
    };
    mockApi.listFeed.mockResolvedValue({ items: [post('p-1', at(0), { kind: 'plan', body: 'Pizza night', plan })], nextCursor: null });
    render(<Feed />);
    expect(await screen.findByText('Vote on the date and place')).toBeTruthy();
    expect(screen.getByText(/Place to be decided/)).toBeTruthy();
    expect(screen.getByText(/Date to be decided/)).toBeTruthy();
    expect(screen.getByText('Hosted by Grace')).toBeTruthy();
    expect(screen.getAllByText('Pizza night')).toHaveLength(1);
    fireEvent.press(screen.getByRole('button', { name: /Open plan$/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/event/[eventId]', params: { eventId: 'e-1' } });
  });

  it('shows a confirmed plan with the short place name and who is going', async () => {
    const plan = {
      id: 'e-2',
      bubbleId: 'b-1',
      title: 'Coffee catch-up',
      status: 'confirmed' as const,
      startsAt: null,
      timeZone: 'UTC',
      localDate: '2030-01-07',
      localTime: '18:00',
      durationMinutes: null,
      locationKind: 'in_person' as const,
      place: 'Blue Bottle Coffee, 66 Mint St, San Francisco, CA 94103',
      placeOpen: false,
      organizerId: 'u-other',
      organizerName: 'Grace',
      series: null,
      myResponse: 'yes' as const,
      counts: { yes: 3, maybe: 0, no: 0 },
    };
    mockApi.listFeed.mockResolvedValue({ items: [post('p-1', at(0), { kind: 'plan', body: 'Coffee catch-up', plan })], nextCursor: null });
    render(<Feed />);
    expect(await screen.findByText('You’re going ✓')).toBeTruthy();
    expect(screen.getByText(/Blue Bottle Coffee$/)).toBeTruthy();
    expect(screen.queryByText(/66 Mint St/)).toBeNull();
    expect(screen.getByText('3 going')).toBeTruthy();
  });

  it('shows a life update as a card with its label, rating and a way to open it', async () => {
    const activity = { type: 'did' as const, title: 'I finished a 10k marathon', verdict: 'highly_recommend' as const, rating: 5, links: [], emoji: '🏃' };
    mockApi.listFeed.mockResolvedValue({
      items: [post('p-1', at(0), { kind: 'activity', body: 'Sub-hour finish', activity, replyCount: 2, authorId: 'u-me', authorName: 'Me' })],
      nextCursor: null,
    });
    render(<Feed />);
    expect(await screen.findByText('I finished a 10k marathon')).toBeTruthy();
    expect(screen.getByText('🏃', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText(/Love it/)).toBeTruthy();
    expect(screen.getByText('Sub-hour finish')).toBeTruthy();
    expect(screen.getByText('See details')).toBeTruthy();
    expect(screen.getByText('2 replies')).toBeTruthy();
    expect(screen.getByText(/^You · /)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /See details$/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/post/[postId]', params: { postId: 'p-1' } });
  });

  it('keeps a plain update as a chat message, not a card', async () => {
    mockApi.listFeed.mockResolvedValue({ items: [post('p-1', at(0), { body: 'Running late' })], nextCursor: null });
    render(<Feed />);
    expect(await screen.findByText('Running late')).toBeTruthy();
    expect(screen.queryByText('See details')).toBeNull();
  });
});

describe('chat composer', () => {
  const onSent = jest.fn();
  beforeEach(() => jest.clearAllMocks());

  it('sends nothing until there is something to send, then posts an update', async () => {
    mockApi.createPost.mockResolvedValue(post('p-9', at(0)));
    render(<ChatComposer bubbleId="b-1" bubbleName="Book Club" onSent={onSent} />);
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(mockApi.createPost).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByLabelText('Message Book Club'), '  See you all there  ');
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({ bubbleId: 'b-1', kind: 'update', body: 'See you all there', mediaIds: [] });
    expect(screen.getByLabelText('Message Book Club').props.value).toBe('');
  });

  it('opens the life update and plan pages from the + menu once the pop-up has closed', async () => {
    render(<ChatComposer bubbleId="b-1" bubbleName="Book Club" onSent={onSent} />);
    for (const [label, route] of [
      ['Share life update', { pathname: '/new-post', params: { bubbleId: 'b-1', kind: 'major_update' } }],
      ['Create plan', { pathname: '/new-event', params: { bubbleId: 'b-1' } }],
    ] as const) {
      fireEvent.press(screen.getByRole('button', { name: 'Add' }));
      fireEvent.press(await screen.findByText(label));
      expect(mockPush).not.toHaveBeenCalled();
      // The Modal mock doesn't report that it finished closing, so do it by hand.
      screen.UNSAFE_getByType(Modal).props.onDismiss();
      expect(mockPush).toHaveBeenCalledWith(route);
      mockPush.mockClear();
    }
  });
});
