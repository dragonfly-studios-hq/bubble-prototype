import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';

import { acceptTarget, hasUnusableLink, orderInvitations } from '@/account/invitations';
import InviteTo from '@/app/(signed-in)/invite-to/[invitationId]';
import Name from '@/app/(signed-in)/name';
import { api } from '@/lib/supabase';
import { PLAIN_LOOK } from '@/looks/looks';

jest.mock('@/lib/supabase', () => ({
  api: { saveProfile: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn() },
}));
const mockApi = jest.mocked(api);

const mockRouter = { push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => ({ invitationId: 'inv-1' }) }));

const mockAccount = { refresh: jest.fn(), dismissLink: jest.fn(), linkToken: null as string | null, account: null as unknown };
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => mockAccount }));

const token = 'a'.repeat(64);
const invitation = (over = {}) => ({
  id: 'inv-1',
  bubbleName: 'Book club',
  invitedBy: 'Grace',
  expiresAt: '2027-01-01T00:00:00Z',
  fromLink: null,
  bubble: { id: 'b1', name: 'Book club', look: PLAIN_LOOK },
  description: 'One book a month',
  members: 3,
  ...over,
});
const account = (invitations: ReturnType<typeof invitation>[]) => ({
  email: 'ada@example.test',
  displayName: null,
  bubbles: [],
  invitations,
  hosting: 0,
});

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
  mockAccount.refresh.mockReset().mockResolvedValue(undefined);
  mockAccount.dismissLink.mockReset().mockResolvedValue(undefined);
  Object.values(mockRouter).forEach((fn) => fn.mockReset());
  mockAccount.linkToken = null;
  mockAccount.account = account([]);
});

describe('invitation helpers', () => {
  it('accepts a link invitation by token and any other by id', () => {
    expect(acceptTarget(invitation({ fromLink: true }), token)).toEqual({ token });
    expect(acceptTarget(invitation(), token)).toEqual({ invitationId: 'inv-1' });
    expect(acceptTarget(invitation({ fromLink: true }), null)).toEqual({ invitationId: 'inv-1' });
  });

  it('flags a saved link that matched no invitation', () => {
    expect(hasUnusableLink(account([invitation()]), token)).toBe(true);
    expect(hasUnusableLink(account([invitation({ fromLink: true })]), token)).toBe(false);
    expect(hasUnusableLink(account([]), null)).toBe(false);
  });

  it('puts the invitation from the opened link first', () => {
    const ordered = orderInvitations([invitation({ id: 'a' }), invitation({ id: 'b', fromLink: true })]);
    expect(ordered.map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('Name', () => {
  function submit(value: string) {
    fireEvent.changeText(screen.getByLabelText('Display name'), value);
    fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  }

  it('rejects a blank name without calling the server', async () => {
    render(<Name />);
    submit('   ');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(mockApi.saveProfile).not.toHaveBeenCalled();
  });

  it('saves a trimmed name and reloads the account', async () => {
    mockApi.saveProfile.mockResolvedValue(undefined);
    render(<Name />);
    submit('  Ada  ');
    await waitFor(() => expect(mockApi.saveProfile).toHaveBeenCalledWith('Ada'));
    await waitFor(() => expect(mockAccount.refresh).toHaveBeenCalled());
  });

  it('names the bubble that invited you', () => {
    mockAccount.account = account([invitation({ fromLink: true })]);
    render(<Name />);
    expect(screen.getByText(/Members of Book club will see this name/)).toBeTruthy();
  });

  it('shows a server failure and lets the person retry', async () => {
    mockApi.saveProfile.mockRejectedValue(new BubbleError('unknown', 'Something went wrong.'));
    render(<Name />);
    submit('Ada');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Something went wrong/);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });
});

describe('an invitation', () => {
  const open = (over = {}) => {
    mockAccount.account = account([invitation(over)]);
    render(<InviteTo />);
  };
  const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

  it('says only what you need to decide', () => {
    open();
    expect(screen.getByRole('header', { name: 'Book club' })).toBeTruthy();
    expect(screen.getByText('One book a month')).toBeTruthy();
    expect(screen.getByText('Invited by Grace · 3 people')).toBeTruthy();
  });

  it('says so when it is no longer open', () => {
    render(<InviteTo />);
    expect(screen.getByText('This invitation is no longer open.')).toBeTruthy();
  });

  it('accepts with the link token, clears it and reloads', async () => {
    mockApi.acceptInvite.mockResolvedValue({ bubbleId: 'b1' });
    mockAccount.linkToken = token;
    open({ fromLink: true });
    press('Join');
    await waitFor(() => expect(mockApi.acceptInvite).toHaveBeenCalledWith({ token }));
    await waitFor(() => expect(mockAccount.dismissLink).toHaveBeenCalled());
    await waitFor(() => expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: '/front/[id]', params: { id: 'b1' } }));
    expect(mockAccount.refresh).toHaveBeenCalled();
  });

  it('accepts an invitation found by address using its id and keeps any saved link', async () => {
    mockApi.acceptInvite.mockResolvedValue({ bubbleId: 'b1' });
    mockAccount.linkToken = token;
    open();
    press('Join');
    await waitFor(() => expect(mockApi.acceptInvite).toHaveBeenCalledWith({ invitationId: 'inv-1' }));
    expect(mockAccount.dismissLink).not.toHaveBeenCalled();
  });

  it('declines by id without a reason when none is typed', async () => {
    mockApi.declineInvite.mockResolvedValue(undefined);
    open();
    press('No thanks');
    press('Decline');
    await waitFor(() => expect(mockApi.declineInvite).toHaveBeenCalledWith('inv-1', ''));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(mockAccount.refresh).toHaveBeenCalled();
  });

  it('sends the reason you type', async () => {
    mockApi.declineInvite.mockResolvedValue(undefined);
    open();
    press('No thanks');
    expect(mockApi.declineInvite).not.toHaveBeenCalled();
    const box = screen.getByLabelText('Reason for declining');
    expect(box.props.maxLength).toBe(144);
    fireEvent.changeText(box, 'Too busy');
    press('Decline');
    await waitFor(() => expect(mockApi.declineInvite).toHaveBeenCalledWith('inv-1', 'Too busy'));
  });

  it('clears a declined link from the phone', async () => {
    mockApi.declineInvite.mockResolvedValue(undefined);
    open({ fromLink: true });
    press('No thanks');
    press('Decline');
    await waitFor(() => expect(mockAccount.dismissLink).toHaveBeenCalled());
  });

  it('reloads when the invitation is no longer available', async () => {
    mockApi.acceptInvite.mockRejectedValue(new BubbleError('invitation_unavailable', 'No active invitation for this account.'));
    open();
    press('Join');
    expect(await screen.findByRole('alert')).toHaveTextContent(/No active invitation/);
    expect(mockAccount.refresh).toHaveBeenCalled();
  });
});
