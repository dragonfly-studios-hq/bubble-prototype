import { render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { BubbleError } from '@bubble/shared';

import { AccountProvider, useAccount } from '@/account/AccountProvider';
import { pendingInvite } from '@/auth/invite';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { claimInviteLink: jest.fn(), getAccount: jest.fn() } }));
jest.mock('@/auth/invite', () => ({ pendingInvite: { get: jest.fn(), set: jest.fn(), clear: jest.fn() } }));
const mockApi = jest.mocked(api);
const mockPending = jest.mocked(pendingInvite);
const token = 'ef'.repeat(32);

function Probe() {
  const { status, linkToken } = useAccount();
  return <Text>{`${status}:${linkToken ?? 'none'}`}</Text>;
}
const open = () =>
  render(
    <AccountProvider>
      <Probe />
    </AccountProvider>,
  );

beforeEach(() => {
  jest.resetAllMocks();
  mockApi.getAccount.mockResolvedValue({ email: 'a@b.test', displayName: 'Ada', bubbles: [], invitations: [], hosting: 0 });
  mockPending.clear.mockResolvedValue(undefined);
});

describe('opening an invitation link', () => {
  it('claims the saved link before loading the account', async () => {
    mockPending.get.mockResolvedValue(token);
    mockApi.claimInviteLink.mockResolvedValue({ invitationId: 'i-1' });
    open();
    expect(await screen.findByText(`ready:${token}`)).toBeTruthy();
    expect(mockApi.claimInviteLink).toHaveBeenCalledWith(token);
    expect(mockApi.getAccount).toHaveBeenCalledWith(token);
  });

  it('keeps the link when it cannot be claimed so Home can say so', async () => {
    mockPending.get.mockResolvedValue(token);
    mockApi.claimInviteLink.mockRejectedValue(new BubbleError('invitation_unavailable', 'That invitation link can’t be used.'));
    open();
    expect(await screen.findByText(`ready:${token}`)).toBeTruthy();
  });

  it('drops the link when the person is already in that bubble', async () => {
    mockPending.get.mockResolvedValue(token);
    mockApi.claimInviteLink.mockRejectedValue(new BubbleError('already_member', 'You’re already in that bubble.'));
    open();
    expect(await screen.findByText('ready:none')).toBeTruthy();
    expect(mockPending.clear).toHaveBeenCalled();
    expect(mockApi.getAccount).toHaveBeenCalledWith(undefined);
  });

  it('reports a network failure instead of swallowing it', async () => {
    mockPending.get.mockResolvedValue(token);
    mockApi.claimInviteLink.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
    open();
    expect(await screen.findByText('error:none')).toBeTruthy();
  });

  it('does nothing extra without a saved link', async () => {
    mockPending.get.mockResolvedValue(null);
    open();
    await waitFor(() => expect(screen.getByText('ready:none')).toBeTruthy());
    expect(mockApi.claimInviteLink).not.toHaveBeenCalled();
  });
});
