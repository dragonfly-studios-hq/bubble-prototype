import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Bubble } from '@bubble/shared';

import BubblesTab from '@/app/(signed-in)/(tabs)/bubbles';
import { splitBubbles } from '@/bubbles/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { getHome: jest.fn(), setPin: jest.fn() } }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockPush = jest.fn();
jest.mock('@/live/LiveProvider', () => ({ useLive: jest.fn() }));

const B1 = '00000000-0000-4000-8000-00000000b001';
const B2 = '00000000-0000-4000-8000-00000000b002';
const B3 = '00000000-0000-4000-8000-00000000b003';
const bubble = (id: string, name: string, role: 'admin' | 'member' = 'member'): Bubble =>
  ({ id, name, description: '', role, members: [{}, {}], invitations: [], referrals: [] }) as unknown as Bubble;
const list = [bubble(B1, 'Book club', 'admin'), bubble(B2, 'Hiking'), bubble(B3, 'Chess')];

const mockAccount = { bubbles: list };
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: mockAccount, refresh: jest.fn() }) }));

const mockApi = jest.mocked(api);
const homeWith = (pins: { id: string; name: string }[]) => ({ actions: [], actionCount: 0, unreadMessages: 0, pins, recent: [], events: [] });

describe('splitBubbles', () => {
  it('puts pinned bubbles first in pin order and leaves the rest as listed', () => {
    const { pinned, others } = splitBubbles(list, [B3, B1]);
    expect(pinned.map((b) => b.name)).toEqual(['Chess', 'Book club']);
    expect(others.map((b) => b.name)).toEqual(['Hiking']);
  });

  it('ignores pins for bubbles you are no longer in', () => {
    expect(splitBubbles(list, ['00000000-0000-4000-8000-00000000b999']).pinned).toEqual([]);
  });
});

describe('Bubbles tab', () => {
  it('shows pinned bubbles first and opens a bubble', async () => {
    mockApi.getHome.mockResolvedValue(homeWith([{ id: B2, name: 'Hiking' }]));
    render(<BubblesTab />);
    expect(await screen.findByText('Pinned')).toBeTruthy();
    expect(screen.getByText('All bubbles')).toBeTruthy();
    expect(screen.getByText('2 members · Host')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Hiking' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/feed/[id]', params: { id: B2 } });
  });

  it('pins a bubble with one tap', async () => {
    mockApi.getHome.mockResolvedValue(homeWith([]));
    mockApi.setPin.mockResolvedValue([{ id: B3, name: 'Chess' }]);
    render(<BubblesTab />);
    fireEvent.press(await screen.findByRole('button', { name: 'Pin Chess' }));
    expect(mockApi.setPin).toHaveBeenCalledWith(B3, true);
    expect(await screen.findByRole('button', { name: 'Unpin Chess' })).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Pinned')).toBeTruthy());
  });
});
