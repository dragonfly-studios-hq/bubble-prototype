import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';

import Join from '@/app/(signed-in)/join';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { listIntroductions: jest.fn(), joinWithLink: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn() } }));
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ replace: mockReplace }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const mockReplace = jest.fn();
const mockRefresh = jest.fn();
const mockAccount = { invitations: [] as unknown[] };
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: mockAccount, linkToken: null, dismissLink: jest.fn(), refresh: mockRefresh }),
}));

const mockApi = jest.mocked(api);
const B2 = '00000000-0000-4000-8000-00000000b002';

beforeEach(() => {
  jest.clearAllMocks();
  mockAccount.invitations = [];
  mockApi.listIntroductions.mockResolvedValue([]);
});

describe('Join a bubble', () => {
  it('says there are no pending invites, and still offers a link', async () => {
    render(<Join />);
    expect(await screen.findByText('No pending invites')).toBeTruthy();
    expect(screen.getByLabelText('Invite link')).toBeTruthy();
  });

  it('lists every pending invitation', async () => {
    mockAccount.invitations = Array.from({ length: 7 }, (_, n) => ({
      id: `inv-${n}`, bubbleName: `Club ${n}`, invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false,
    }));
    render(<Join />);
    expect(await screen.findByText('Club 6')).toBeTruthy();
    expect(screen.queryByText('No pending invites')).toBeNull();
  });

  it('joins from a pasted invite link and opens the bubble', async () => {
    mockApi.joinWithLink.mockResolvedValue({ bubbleId: B2 });
    render(<Join />);
    fireEvent.changeText(await screen.findByLabelText('Invite link'), 'Join us: bubble://invite/' + 'ab'.repeat(32));
    fireEvent.press(screen.getByRole('button', { name: 'Join' }));
    await waitFor(() => expect(mockApi.joinWithLink).toHaveBeenCalledWith('ab'.repeat(32)));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/feed/[id]', params: { id: B2 } }));
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('explains a pasted text that is not an invite and a link that cannot be used', async () => {
    mockApi.joinWithLink.mockRejectedValue(new BubbleError('invitation_unavailable', 'That invitation link can’t be used.'));
    render(<Join />);
    fireEvent.changeText(await screen.findByLabelText('Invite link'), 'hello');
    fireEvent.press(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Paste the invite link you were sent.');
    expect(mockApi.joinWithLink).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText('Invite link'), 'cd'.repeat(32));
    fireEvent.press(screen.getByRole('button', { name: 'Join' }));
    expect(await screen.findByText('That invitation link can’t be used.')).toBeTruthy();
  });
});
