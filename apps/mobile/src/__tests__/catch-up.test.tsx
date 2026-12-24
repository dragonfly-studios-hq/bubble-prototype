import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { CatchUpItem } from '@bubble/shared';
import { FlatList } from 'react-native';

import CatchUp from '@/app/(signed-in)/catch-up';
import { describeCatchUp } from '@/catchup/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { listCatchUp: jest.fn(), markCatchUpSeen: jest.fn() } }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockPush = jest.fn();
const mockApi = jest.mocked(api);

const at = '2030-01-01T10:00:00Z';
const item = (n: number, overrides: Partial<CatchUpItem> = {}): CatchUpItem =>
  ({
    kind: 'post',
    id: `00000000-0000-4000-8000-00000000a0${String(n).padStart(2, '0')}`,
    at,
    bubble: { id: '00000000-0000-4000-8000-00000000b001', name: 'Book club' },
    actor: { userId: 'u-other', displayName: `Person ${n}` },
    unread: false,
    postKind: 'update',
    title: null,
    activityType: null,
    ...overrides,
  }) as CatchUpItem;

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.markCatchUpSeen.mockResolvedValue(undefined);
});

describe('Catch up page', () => {
  it('marks everything seen on opening but keeps the new ones marked, and loads more as you scroll', async () => {
    const first = [item(1, { unread: true }), item(2)];
    const cursor = { at, id: first[1]!.id };
    mockApi.listCatchUp.mockImplementation(async (options) =>
      options?.before ? { items: [item(3)], nextCursor: null, unread: 0 } : { items: first, nextCursor: cursor, unread: 1 },
    );
    render(<CatchUp />);
    expect(await screen.findByText('Person 1 posted an update')).toBeTruthy();
    await waitFor(() => expect(mockApi.markCatchUpSeen).toHaveBeenCalledTimes(1));
    mockApi.listCatchUp.mockImplementation(async (options) =>
      options?.before ? { items: [item(3)], nextCursor: null, unread: 0 } : { items: [item(1), item(2)], nextCursor: cursor, unread: 0 },
    );
    fireEvent(screen.UNSAFE_getByType(FlatList), 'endReached');
    expect(await screen.findByText('Person 3 posted an update')).toBeTruthy();
    expect(mockApi.listCatchUp).toHaveBeenLastCalledWith({ before: cursor, limit: 20 });
    expect(screen.getByRole('button', { name: /^New, Person 1 posted an update/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Person 2 posted an update/ })).toBeTruthy();
  });

  it('says so when there is nothing yet', async () => {
    mockApi.listCatchUp.mockResolvedValue({ items: [], nextCursor: null, unread: 0 });
    render(<CatchUp />);
    expect(await screen.findByText(/Nothing new yet/)).toBeTruthy();
  });

  it('offers to try again after a failure', async () => {
    mockApi.listCatchUp.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ items: [item(1)], nextCursor: null, unread: 0 });
    render(<CatchUp />);
    fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Person 1 posted an update')).toBeTruthy();
  });
});

describe('describeCatchUp', () => {
  it('words each kind and says where it leads', () => {
    expect(describeCatchUp(item(1, { postKind: 'major_update' } as never))).toMatchObject({ headline: 'Person 1 shared a major update', detail: null });
    expect(describeCatchUp(item(2, { postKind: 'activity', title: 'Pho Bar' } as never))).toMatchObject({ headline: 'Person 2 posted an activity', detail: 'Pho Bar' });
    expect(describeCatchUp(item(3, { kind: 'event', title: 'Brunch' } as never))).toMatchObject({
      headline: 'Person 3 created an event',
      detail: 'Brunch',
      href: { pathname: '/event/[eventId]' },
    });
  });
});
