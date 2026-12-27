import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import type { Recommendation } from '@bubble/shared';

import Recommendations from '@/app/(signed-in)/recommendations/[id]';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { listRecommendations: jest.fn() } }));
const mockApi = jest.mocked(api);

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ id: 'b-1' }),
  useFocusEffect: (effect: () => void) => {
    mockUseEffect(effect, [effect]);
  },
  Redirect: () => null,
  Stack: { Screen: () => null },
}));
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: { bubbles: [{ id: 'b-1' }] }, refresh: jest.fn() }),
}));

const entry = (overrides: Partial<Recommendation> = {}): Recommendation => ({
  postId: 'p-1',
  activityType: 'ate',
  title: 'Marufuku Ramen',
  verdict: 'highly_recommend',
  rating: 5,
  authorId: 'u-1',
  authorName: 'Grace',
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe('recommendation history', () => {
  beforeEach(() => jest.clearAllMocks());

  it('lists entries, filters by activity type and opens the original thread', async () => {
    mockApi.listRecommendations.mockResolvedValue({ items: [entry()], nextCursor: null });
    render(<Recommendations />);
    const row = await screen.findByRole('button', { name: '5 stars, Love it: I ate Marufuku Ramen, by Grace' });

    fireEvent.press(row);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/post/[postId]', params: { postId: 'p-1' } });

    mockApi.listRecommendations.mockResolvedValue({ items: [], nextCursor: null });
    fireEvent.press(screen.getByRole('radio', { name: 'I watched' }));
    expect(await screen.findByText('No “I watched” recommendations yet.')).toBeTruthy();
    await waitFor(() => expect(mockApi.listRecommendations).toHaveBeenLastCalledWith('b-1', { type: 'watched', limit: 20 }));
  });

  it('explains how to start the history when it is empty', async () => {
    mockApi.listRecommendations.mockResolvedValue({ items: [], nextCursor: null });
    render(<Recommendations />);
    expect(await screen.findByText(/No recommendations yet\. Share a recommendation/)).toBeTruthy();
  });
});
