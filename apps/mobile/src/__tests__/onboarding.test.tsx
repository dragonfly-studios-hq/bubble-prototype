import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';

import { InviteRow } from '@/account/InviteRow';
import { acceptTarget, hasUnusableLink, orderInvitations, splitInvitations } from '@/account/invitations';
import Name from '@/app/(signed-in)/name';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: { saveProfile: jest.fn(), acceptInvite: jest.fn(), declineInvite: jest.fn() },
}));
const mockApi = jest.mocked(api);

const mockAccount = { refresh: jest.fn(), dismissLink: jest.fn(), linkToken: null as string | null, account: null as unknown };
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => mockAccount }));

const token = 'a'.repeat(64);
const invitation = (over = {}) => ({
  id: 'inv-1',
  bubbleName: 'Book club',
  invitedBy: 'Grace',
  expiresAt: '2027-01-01T00:00:00Z',
  fromLink: null,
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

  it('caps the home list and counts the rest', () => {
    const many = Array.from({ length: 7 }, (_, n) => invitation({ id: `i${n}` }));
    const { shown, more } = splitInvitations(many as never);
    expect([shown.length, more]).toEqual([5, 2]);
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

describe('InviteRow', () => {
  it('accepts with the link token, clears it and reloads', async () => {
    mockApi.acceptInvite.mockResolvedValue({ bubbleId: 'b1' });
    mockAccount.linkToken = token;
    render(<InviteRow invitation={invitation({ fromLink: true })} />);
    fireEvent.press(screen.getByRole('button', { name: 'Accept invitation to Book club' }));
    await waitFor(() => expect(mockApi.acceptInvite).toHaveBeenCalledWith({ token }));
    await waitFor(() => expect(mockAccount.dismissLink).toHaveBeenCalled());
    expect(mockAccount.refresh).toHaveBeenCalled();
  });

  it('accepts an invitation found by address using its id and keeps any saved link', async () => {
    mockApi.acceptInvite.mockResolvedValue({ bubbleId: 'b1' });
    mockAccount.linkToken = token;
    render(<InviteRow invitation={invitation()} />);
    fireEvent.press(screen.getByRole('button', { name: 'Accept invitation to Book club' }));
    await waitFor(() => expect(mockApi.acceptInvite).toHaveBeenCalledWith({ invitationId: 'inv-1' }));
    expect(mockAccount.dismissLink).not.toHaveBeenCalled();
  });

  it('declines by id without a reason when none is typed', async () => {
    mockApi.declineInvite.mockResolvedValue(undefined);
    render(<InviteRow invitation={invitation()} />);
    fireEvent.press(screen.getByRole('button', { name: 'Decline invitation to Book club' }));
    fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(mockApi.declineInvite).toHaveBeenCalledWith('inv-1', ''));
    expect(mockAccount.refresh).toHaveBeenCalled();
  });

  it('clears a declined link from the phone', async () => {
    mockApi.declineInvite.mockResolvedValue(undefined);
    render(<InviteRow invitation={invitation({ fromLink: true })} />);
    fireEvent.press(screen.getByRole('button', { name: 'Decline invitation to Book club' }));
    fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(mockAccount.dismissLink).toHaveBeenCalled());
  });

  it('reloads when the invitation is no longer available', async () => {
    mockApi.acceptInvite.mockRejectedValue(new BubbleError('invitation_unavailable', 'No active invitation for this account.'));
    render(<InviteRow invitation={invitation()} />);
    fireEvent.press(screen.getByRole('button', { name: 'Accept invitation to Book club' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No active invitation/);
    expect(mockAccount.refresh).toHaveBeenCalled();
  });
});
