import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Notification } from '@bubble/shared';
import { Text } from 'react-native';

import Notifications from '@/app/(signed-in)/notifications';
import { LiveProvider, useLive } from '@/live/LiveProvider';
import { parseSignal, wants } from '@/live/rules';
import { api, supabase } from '@/lib/supabase';
import { enablePush, forgetPush } from '@/notifications/push';
import { describeNotification, pushDestination } from '@/notifications/rules';

jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@/lib/supabase', () => ({
  api: {
    listNotifications: jest.fn(),
    notificationCount: jest.fn(),
    markNotificationsRead: jest.fn(),
    registerDevice: jest.fn(),
    unregisterDevice: jest.fn(),
  },
  supabase: { realtime: { setAuth: jest.fn() }, channel: jest.fn(), removeChannel: jest.fn() },
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (run: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(run, []),
  Stack: { Screen: () => null },
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { eas: { projectId: 'project' } } } } }));
const mockModule = {
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
};
jest.mock('expo-notifications', () => mockModule);
let mockNativePresent = true;
jest.mock('expo', () => ({ requireOptionalNativeModule: () => (mockNativePresent ? {} : null) }));

const mockApi = jest.mocked(api);
const mockSupabase = jest.mocked(supabase);

const base: Notification = {
  id: 'n1',
  kind: 'reply',
  createdAt: '2030-01-02T00:00:00Z',
  readAt: null,
  detail: null,
  postId: 'p1',
  replyId: 'r1',
  threadId: null,
  invitationId: null,
  actor: { userId: 'u-cara', displayName: 'Cara' },
  bubble: { id: 'b1', name: 'Book club' },
  event: null,
};
const note = (overrides: Partial<Notification>): Notification => ({ ...base, ...overrides });

describe('what a notification says and where it leads', () => {
  it('describes each kind without any message text', () => {
    expect(describeNotification(base)).toMatchObject({
      title: 'Cara replied to you',
      detail: 'Book club',
      href: { pathname: '/front/[id]', params: { id: 'b1', s: 'post', x: 'p1' } },
    });
    expect(describeNotification(note({ kind: 'message', postId: null, threadId: 't1' }))).toMatchObject({
      title: 'Cara sent you a message',
      href: { pathname: '/messages/[userId]', params: { userId: 'u-cara' } },
    });
    expect(describeNotification(note({ kind: 'invitation', postId: null }))).toMatchObject({
      title: 'Cara invited you to Book club',
      href: '/',
    });
    const event = { id: 'e1', title: 'Picnic', startsAt: '2030-06-01T18:00:00Z', timeZone: 'UTC' };
    expect(describeNotification(note({ kind: 'reminder', detail: '1h', event, actor: null }))).toMatchObject({
      title: 'Picnic starts within the hour',
      href: { pathname: '/event/[eventId]', params: { eventId: 'e1' } },
    });
    expect(describeNotification(note({ kind: 'reminder', detail: '24h', event, actor: null })).title).toBe('Picnic is tomorrow');
    expect(describeNotification(note({ kind: 'reminder', detail: '120m', event, actor: null })).title).toBe('Picnic starts in 2 hours');
    expect(describeNotification(note({ kind: 'reminder', detail: '15m', event, actor: null })).title).toBe('Picnic starts in 15 minutes');
  });

  it('describes reactions, newcomers and new gatherings', () => {
    expect(describeNotification(note({ kind: 'reaction' }))).toMatchObject({
      title: 'Cara reacted to your reply',
      href: { pathname: '/front/[id]', params: { id: 'b1', s: 'post', x: 'p1' } },
    });
    expect(describeNotification(note({ kind: 'mention' }))).toMatchObject({
      title: 'Cara tagged you in a post',
      href: { pathname: '/front/[id]', params: { id: 'b1', s: 'post', x: 'p1' } },
    });
    expect(pushDestination({ kind: 'mention' })).toBe('/notifications');
    expect(describeNotification(note({ kind: 'reaction', replyId: null })).title).toBe('Cara reacted to your post');
    expect(describeNotification(note({ kind: 'member_joined', postId: null, replyId: null }))).toMatchObject({
      title: 'Cara joined Book club',
      href: { pathname: '/bubble/[id]', params: { id: 'b1' } },
    });
    const event = { id: 'e1', title: 'Picnic', startsAt: '2030-06-01T18:00:00Z', timeZone: 'UTC' };
    const planned = describeNotification(note({ kind: 'event_created', postId: null, replyId: null, event }));
    expect(planned).toMatchObject({ title: 'Cara planned Picnic', href: { pathname: '/event/[eventId]', params: { eventId: 'e1' } } });
    expect(planned.detail).toContain('Book club');
    const photos = { kind: 'photos', postId: null, replyId: null, event } as const;
    expect(describeNotification(note({ ...photos, detail: '3' }))).toMatchObject({ title: 'Cara added 3 photos to Picnic', detail: 'Book club', href: { pathname: '/front/[id]', params: { id: 'b1', s: 'album', x: 'e1' } } });
    expect(describeNotification(note({ ...photos, detail: '1' })).title).toBe('Cara added a photo to Picnic');
    expect(describeNotification(note({ kind: 'event_updated', detail: 'poll', postId: null, replyId: null, event })).title).toBe('Cara reopened voting on Picnic');
    expect(describeNotification(note({ kind: 'event_updated', detail: 'changed', postId: null, replyId: null, event }))).toMatchObject({
      title: 'Cara updated Picnic',
      href: { pathname: '/event/[eventId]', params: { eventId: 'e1' } },
    });
    expect(pushDestination({ kind: 'event_updated' })).toBe('/notifications');
  });

  it('says a chat has new messages without saying what', () => {
    expect(describeNotification(note({ kind: 'chat', postId: null, replyId: null }))).toEqual({
      title: 'New messages in Book club',
      detail: null,
      href: { pathname: '/front/[id]', params: { id: 'b1' } },
    });
  });

  it('points a game reminder at the game', () => {
    const game = '00000000-0000-4000-8000-00000000a001';
    expect(describeNotification(note({ kind: 'game', detail: game, postId: null, replyId: null, actor: null }))).toEqual({
      title: 'Today’s round is waiting in Book club',
      detail: 'Play before the day ends',
      href: { pathname: '/game/[id]', params: { id: game } },
    });
    expect(pushDestination({ kind: 'game', bubbleId: 'b1' })).toEqual({ pathname: '/front/[id]', params: { id: 'b1' } });
  });

  it('routes a tapped alert by its kind and ignores anything unexpected', () => {
    expect(pushDestination({ kind: 'message', notificationId: 'n' })).toBe('/inbox');
    expect(pushDestination({ kind: 'invitation' })).toBe('/');
    expect(pushDestination({ kind: 'chat', bubbleId: 'b1' })).toEqual({ pathname: '/front/[id]', params: { id: 'b1' } });
    expect(pushDestination({ kind: 'chat' })).toBe('/');
    expect(pushDestination({ kind: 'reply' })).toBe('/notifications');
    expect(pushDestination({ kind: 'member_joined' })).toBe('/notifications');
    expect(pushDestination({ kind: 'surprise' })).toBeNull();
    expect(pushDestination(undefined)).toBeNull();
  });
});

describe('notifications screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModule.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
  });

  it('lists notifications, marks one read on tap and opens its target', async () => {
    mockApi.listNotifications.mockResolvedValue({ items: [base], nextCursor: null, unread: 1 });
    mockApi.markNotificationsRead.mockResolvedValue(0);
    render(<Notifications />);
    fireEvent.press(await screen.findByLabelText('Unread, Cara replied to you, Book club'));
    expect(mockApi.markNotificationsRead).toHaveBeenCalledWith(['n1']);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: 'b1', s: 'post', x: 'p1' } });
    // Compared as a boolean: printing a whole element on the first try can use up the wait on a busy computer.
    await waitFor(() => expect(screen.queryByText('Mark all as read') === null).toBe(true));
  });

  it('marks everything read', async () => {
    mockApi.listNotifications.mockResolvedValue({ items: [base, note({ id: 'n2', postId: 'p2' })], nextCursor: null, unread: 2 });
    mockApi.markNotificationsRead.mockResolvedValue(0);
    render(<Notifications />);
    const button = await screen.findByText('Mark all as read');
    await act(async () => {
      fireEvent.press(button);
    });
    expect(mockApi.markNotificationsRead).toHaveBeenCalledWith(undefined);
    expect(screen.queryByText('Mark all as read')).toBeNull();
  });

  it('shows an empty state and a retry when loading fails', async () => {
    mockApi.listNotifications.mockResolvedValueOnce({ items: [], nextCursor: null, unread: 0 });
    const first = render(<Notifications />);
    expect(await screen.findByText(/Nothing new/)).toBeTruthy();
    first.unmount();
    mockApi.listNotifications.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ items: [], nextCursor: null, unread: 0 });
    render(<Notifications />);
    fireEvent.press(await screen.findByText('Try again'));
    expect(await screen.findByText(/Nothing new/)).toBeTruthy();
  });
});

const B1 = '00000000-0000-4000-8000-00000000b001';
const B2 = '00000000-0000-4000-8000-00000000b002';
const T = '00000000-0000-4000-8000-00000000d001';

describe('live updates', () => {
  type Handlers = { message?: (m: { payload: unknown }) => void; status?: (s: string) => void };
  let handlers: Handlers;
  const channel: { on: jest.Mock; subscribe: jest.Mock } = {
    on: jest.fn((_type: string, _filter: unknown, run: Handlers['message']) => {
      handlers.message = run;
      return channel;
    }),
    subscribe: jest.fn((run: Handlers['status']) => {
      handlers.status = run;
      return channel;
    }),
  };

  function Probe({ onChange, bubbleId }: { onChange: () => void; bubbleId?: string }) {
    useLive(['feed'], onChange, bubbleId);
    return <Text>probe</Text>;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    handlers = {};
    mockSupabase.realtime.setAuth.mockResolvedValue(undefined);
    mockSupabase.channel.mockReturnValue(channel as never);
  });
  afterEach(() => jest.useRealTimers());

  async function mount(onChange: () => void, bubbleId?: string) {
    const view = render(
      <LiveProvider userId="u-me">
        <Probe onChange={onChange} bubbleId={bubbleId} />
      </LiveProvider>,
    );
    await act(async () => {});
    return view;
  }

  it('joins the person’s private channel and refetches once for a burst of signals', async () => {
    const onChange = jest.fn();
    await mount(onChange, B1);
    expect(mockSupabase.channel).toHaveBeenCalledWith('user:u-me', { config: { private: true } });
    act(() => {
      handlers.message?.({ payload: { scope: 'feed', bubbleId: B1 } });
      handlers.message?.({ payload: { scope: 'feed', bubbleId: B1 } });
      handlers.message?.({ payload: { scope: 'feed' } });
    });
    expect(onChange).not.toHaveBeenCalled();
    act(() => void jest.advanceTimersByTime(500));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('ignores other scopes, other bubbles and malformed signals', async () => {
    const onChange = jest.fn();
    await mount(onChange, B1);
    act(() => {
      handlers.message?.({ payload: { scope: 'dm' } });
      handlers.message?.({ payload: { scope: 'feed', bubbleId: B2 } });
      handlers.message?.({ payload: { scope: 'nonsense' } });
      handlers.message?.({ payload: 'text' });
      jest.advanceTimersByTime(500);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('refetches after a reconnect but not after the first join', async () => {
    const onChange = jest.fn();
    await mount(onChange);
    act(() => {
      handlers.status?.('SUBSCRIBED');
      jest.advanceTimersByTime(500);
    });
    expect(onChange).not.toHaveBeenCalled();
    act(() => {
      handlers.status?.('SUBSCRIBED');
      jest.advanceTimersByTime(500);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('leaves the channel when the screen goes away', async () => {
    const view = await mount(jest.fn());
    view.unmount();
    expect(mockSupabase.removeChannel).toHaveBeenCalledWith(channel);
  });

  it('reads a payload delivered wrapped, and filters by bubble', () => {
    expect(parseSignal({ scope: 'dm', threadId: T })).toEqual({ scope: 'dm', threadId: T });
    expect(parseSignal({ event: 'refresh', payload: { scope: 'events' } })).toEqual({ scope: 'events' });
    expect(parseSignal({ scope: 'other' })).toBeNull();
    expect(wants({ scope: 'feed', bubbleId: B1 }, ['feed'], B1)).toBe(true);
    expect(wants({ scope: 'feed', bubbleId: B2 }, ['feed'], B1)).toBe(false);
    expect(wants({ scope: 'feed' }, ['feed'], B1)).toBe(true);
    expect(wants({ scope: 'dm' }, ['feed'])).toBe(false);
  });
});

describe('phone alerts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModule.getExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[abc123]' });
  });

  it('registers the phone only after permission is granted', async () => {
    mockModule.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    mockModule.requestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    expect(await enablePush()).toEqual({ status: 'denied' });
    expect(mockApi.registerDevice).not.toHaveBeenCalled();

    mockModule.requestPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockApi.registerDevice.mockResolvedValue(undefined);
    expect(await enablePush()).toEqual({ status: 'on' });
    expect(mockApi.registerDevice).toHaveBeenCalledWith('ExponentPushToken[abc123]');
  });

  it('reports a failure instead of throwing, and forgets the phone best-effort on sign-out', async () => {
    mockModule.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockApi.registerDevice.mockRejectedValue(new Error('offline'));
    expect(await enablePush()).toEqual({ status: 'unavailable', reason: 'offline' });
    mockApi.unregisterDevice.mockRejectedValue(new Error('offline'));
    await expect(forgetPush()).resolves.toBeUndefined();
    expect(mockApi.unregisterDevice).toHaveBeenCalledWith('ExponentPushToken[abc123]');
  });

  it('stays off, without loading the package, in a build that lacks the native module', async () => {
    let push!: typeof import('@/notifications/push');
    mockNativePresent = false;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      push = require('@/notifications/push');
    });
    expect(push.notificationsModule()).toBeNull();
    expect(await push.pushStatus()).toBe('unavailable');
    await expect(push.forgetPush()).resolves.toBeUndefined();
    expect(mockModule.getPermissionsAsync).not.toHaveBeenCalled();
    mockNativePresent = true;
  });
});
