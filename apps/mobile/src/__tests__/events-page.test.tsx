import { fireEvent, render, screen } from '@testing-library/react-native';

import Events from '@/app/(signed-in)/plans';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { listUpcomingPlans: jest.fn(), setRsvp: jest.fn() } }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockPush = jest.fn();
let mockParams: { bubbleId?: string } = {};
const mockAccount = { bubbles: [] as { id: string; name: string }[] };
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: mockAccount }) }));

const mockApi = jest.mocked(api);
const B1 = '00000000-0000-4000-8000-00000000b001';
const B2 = '00000000-0000-4000-8000-00000000b002';

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockApi.listUpcomingPlans.mockResolvedValue({ items: [], total: 0, nextCursor: null });
});

describe('Plans page', () => {
  it('needs a bubble before a plan can be made', async () => {
    mockAccount.bubbles = [];
    render(<Events />);
    expect(await screen.findByText('Join or create a bubble to plan something.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Make a plan' }));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('plans straight away in the only bubble', async () => {
    mockAccount.bubbles = [{ id: B1, name: 'Book club' }];
    render(<Events />);
    fireEvent.press(await screen.findByRole('button', { name: 'Make a plan' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B1, s: 'write', k: 'plan' } });
  });

  it('asks which bubble when there are several', async () => {
    mockAccount.bubbles = [{ id: B1, name: 'Book club' }, { id: B2, name: 'Hiking' }];
    render(<Events />);
    fireEvent.press(await screen.findByRole('button', { name: 'Make a plan' }));
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Plan in Hiking' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B2, s: 'write', k: 'plan' } });
  });

  it('opened for one bubble, says so when it is empty and plans in that bubble without asking', async () => {
    mockAccount.bubbles = [{ id: B1, name: 'Book club' }, { id: B2, name: 'Hiking' }];
    mockParams = { bubbleId: B2 };
    render(<Events />);
    expect(await screen.findByText('Nothing is planned in this bubble yet.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Make a plan' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B2, s: 'write', k: 'plan' } });
  });

  it('opened for one bubble, says so when it is empty and plans in that bubble without asking', async () => {
    mockAccount.bubbles = [{ id: B1, name: 'Book club' }, { id: B2, name: 'Hiking' }];
    mockParams = { bubbleId: B2 };
    render(<Events />);
    expect(await screen.findByText('Nothing is planned in this bubble yet.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Make a plan' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: B2, s: 'write', k: 'plan' } });
  });
});
