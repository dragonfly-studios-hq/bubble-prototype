import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { BubbleError, type Bubble } from '@bubble/shared';

import AddPeople from '@/app/(signed-in)/add-people/[bubbleId]';
import { AddConnectionsButton, InviteLinkButton, InviteReplies, IssuedCard, PendingInvitations } from '@/bubbles/InvitePanels';
import { LeavePanel } from '@/bubbles/LeavePanel';
import { canDemote, canPromote, inviteLink, isHostMember, isHostOf, leaveAction, orderMembers } from '@/bubbles/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { createBubble: jest.fn(), leaveBubble: jest.fn(), closeBubble: jest.fn(), createInviteLink: jest.fn(), revokeInvite: jest.fn(), listInviteCandidates: jest.fn(), inviteConnection: jest.fn() } }));
const mockApi = jest.mocked(api);

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  useLocalSearchParams: () => ({ bubbleId: 'b-1', name: 'Book club' }),
  Stack: { Screen: () => null },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }));
const mockRefresh = jest.fn();
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ refresh: mockRefresh }) }));

const member = (userId: string, displayName: string, role: 'admin' | 'member') => ({ userId, displayName, role });
const bubble = (role: 'admin' | 'member', members: ReturnType<typeof member>[]): Bubble => ({
  id: 'b-1',
  name: 'Book club',
  description: '',
  vibe: 'chill',
  look: { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null },
  role,
  members,
  invitations: [],
  inviteReplies: [],
  referrals: [], merge: null,
});

const me = 'u-me';

describe('membership rules', () => {
  const two = bubble('admin', [member(me, 'Me', 'admin'), member('u-2', 'Zed', 'member')]);

  it('lets an admin leave directly when another admin remains', () => {
    const shared = bubble('admin', [member(me, 'Me', 'admin'), member('u-2', 'Zed', 'admin')]);
    expect(leaveAction(shared, me)).toBe('leave');
    expect(leaveAction(bubble('member', two.members), 'u-2')).toBe('leave');
  });

  it('makes the last admin hand over, or close when alone', () => {
    expect(leaveAction(two, me)).toBe('hand-over');
    expect(leaveAction(bubble('admin', [member(me, 'Me', 'admin')]), me)).toBe('close');
  });

  it('makes the host hand over even when a co-host remains, and lets a co-host leave', () => {
    const hosted = { ...bubble('admin', [member(me, 'Me', 'admin'), member('u-2', 'Zed', 'admin')]), hostId: me };
    expect(leaveAction(hosted, me)).toBe('hand-over');
    expect(leaveAction({ ...hosted, role: 'admin' }, 'u-2')).toBe('leave');
  });

  it('caps admins at three and keeps at least one', () => {
    const full = bubble('admin', ['a', 'b', 'c'].map((id) => member(id, id, 'admin')));
    expect(canPromote(full)).toBe(false);
    expect(canPromote(two)).toBe(true);
    expect(canDemote(two)).toBe(false);
    expect(canDemote(full)).toBe(true);
  });

  it('knows who the host is, apart from co-hosts', () => {
    const shared = { ...bubble('admin', [member(me, 'Me', 'admin'), member('u-2', 'Zed', 'admin')]), hostId: 'u-2' };
    expect(isHostMember(shared, shared.members[1]!)).toBe(true);
    expect(isHostMember(shared, shared.members[0]!)).toBe(false);
    expect(isHostOf(shared, me)).toBe(false);
    expect(isHostMember(bubble('admin', [member(me, 'Me', 'admin')]), { ...member(me, 'Me', 'admin'), host: true })).toBe(true);
  });

  it('lists admins first, then by name, and builds the invite link', () => {
    const names = orderMembers([member('1', 'Zed', 'member'), member('2', 'Amy', 'member'), member('3', 'Bo', 'admin')]).map(
      (m) => m.displayName,
    );
    expect(names).toEqual(['Bo', 'Amy', 'Zed']);
    expect(inviteLink('abc')).toBe('bubble://invite/abc');
  });
});

describe('LeavePanel', () => {
  const alertSpy = jest.spyOn(Alert, 'alert');
  beforeEach(() => jest.clearAllMocks());

  // Presses the destructive button of the confirmation dialog.
  const confirmLast = () => {
    const buttons = alertSpy.mock.calls.at(-1)?.[2] ?? [];
    buttons.find((b) => b.style === 'destructive')?.onPress?.();
  };

  it('has the last admin pick a successor before leaving', async () => {
    const act = jest.fn(async (work: () => Promise<void>) => (await work(), true));
    render(
      <LeavePanel
        bubble={bubble('admin', [member(me, 'Me', 'admin'), member('u-2', 'Zed', 'member')])}
        userId={me}
        busy={false}
        act={act}
      />,
    );
    fireEvent.press(screen.getByRole('button', { name: 'Leave bubble' }));
    expect(alertSpy).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Zed' }));
    confirmLast();
    await waitFor(() => expect(mockApi.leaveBubble).toHaveBeenCalledWith('b-1', 'u-2'));
  });

  it('offers only closing to a sole member', () => {
    render(<LeavePanel bubble={bubble('admin', [member(me, 'Me', 'admin')])} userId={me} busy={false} act={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Leave bubble' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close bubble' })).toBeTruthy();
  });

  it('shows Close bubble to the host only, not to a co-host', () => {
    const hosted = { ...bubble('admin', [member('u-host', 'Hal', 'admin'), member(me, 'Me', 'admin')]), hostId: 'u-host' };
    render(<LeavePanel bubble={hosted} userId={me} busy={false} act={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Leave bubble' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close bubble' })).toBeNull();
  });
});

describe('invite links for hosts', () => {
  const token = 'cd'.repeat(32);
  const withLinks = (): Bubble => ({
    ...bubble('admin', [member(me, 'Me', 'admin')]),
    invitations: [
      { id: 'i-1', email: null, name: null, kind: 'link', expiresAt: '2030-01-01T00:00:00Z' },
      { id: 'i-2', email: null, name: 'Hal', kind: 'person', expiresAt: '2030-01-01T00:00:00Z' },
    ],
    inviteReplies: [
      { id: 'r-1', name: 'Dan', reason: 'Too busy', at: '2030-01-01T00:00:00Z' },
      { id: 'r-2', name: null, reason: null, at: '2030-01-01T00:00:00Z' },
    ],
  });

  it('creates a link and hands its token over once', async () => {
    mockApi.createInviteLink.mockResolvedValue({ invitationId: 'i-1', token, expiresAt: '2030-01-01T00:00:00Z' });
    const act = jest.fn(async (work: () => Promise<void>) => (await work(), true));
    const onIssued = jest.fn();
    render(<InviteLinkButton bubble={withLinks()} busy={false} act={act} onIssued={onIssued} />);
    fireEvent.press(screen.getByRole('button', { name: 'Create invite link' }));
    await waitFor(() => expect(onIssued).toHaveBeenCalledWith({ email: null, token }));
    expect(mockApi.createInviteLink).toHaveBeenCalledWith('b-1');
  });

  it('describes a link that is not tied to an email, and lets the host revoke it', async () => {
    mockApi.revokeInvite.mockResolvedValue(undefined);
    const act = jest.fn(async (work: () => Promise<void>) => (await work(), true));
    render(<PendingInvitations bubble={withLinks()} busy={false} act={act} />);
    expect(screen.getByText('Invite link')).toBeTruthy();
    expect(screen.getByText('Invited Hal')).toBeTruthy();
    fireEvent.press(screen.getAllByRole('button', { name: 'Revoke' })[0]!);
    await waitFor(() => expect(mockApi.revokeInvite).toHaveBeenCalledWith('i-1'));
  });

  it('shows who declined and why, even without a reason', () => {
    render(<InviteReplies bubble={withLinks()} />);
    expect(screen.getByText('Dan declined')).toBeTruthy();
    expect(screen.getByText('Too busy')).toBeTruthy();
    expect(screen.getByText('Someone declined')).toBeTruthy();
    expect(screen.getByText('No reason given.')).toBeTruthy();
  });

  it('warns that a link works once', () => {
    render(<IssuedCard bubbleName="Book club" issued={{ email: null, token }} onDone={jest.fn()} />);
    expect(screen.getByText('Invite link ready')).toBeTruthy();
    expect(screen.getByText(/works once and expires in 7 days/)).toBeTruthy();
  });
});

describe('adding connections to a bubble', () => {
  const confirmInvite = () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    fireEvent.press(screen.getByRole('button', { name: 'Invite Hal' }));
    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    alertSpy.mockRestore();
    buttons.find((b) => b.text === 'Invite')?.onPress?.();
  };

  beforeEach(() => jest.clearAllMocks());

  it('opens the picker for the bubble from the host’s panel', () => {
    render(<AddConnectionsButton bubble={bubble('admin', [member(me, 'Me', 'admin')])} busy={false} />);
    fireEvent.press(screen.getByRole('button', { name: 'Add from your connections' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/add-people/[bubbleId]', params: { bubbleId: 'b-1', name: 'Book club' } });
  });

  it('invites a connection after confirming and takes them off the list', async () => {
    mockApi.listInviteCandidates.mockResolvedValue([{ userId: 'u-hal', displayName: 'Hal' }]);
    mockApi.inviteConnection.mockResolvedValue({ invitationId: 'i-9', expiresAt: '2030-01-01T00:00:00Z' });
    render(<AddPeople />);
    await screen.findByRole('button', { name: 'Invite Hal' });
    confirmInvite();
    await waitFor(() => expect(mockApi.inviteConnection).toHaveBeenCalledWith('b-1', 'u-hal'));
    expect(await screen.findByText('Invited Hal.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Invite Hal' })).toBeNull();
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('reloads the list when someone was already invited meanwhile', async () => {
    mockApi.listInviteCandidates.mockResolvedValueOnce([{ userId: 'u-hal', displayName: 'Hal' }]).mockResolvedValueOnce([]);
    mockApi.inviteConnection.mockRejectedValue(new BubbleError('already_invited', 'That person already has a pending invitation.'));
    render(<AddPeople />);
    await screen.findByRole('button', { name: 'Invite Hal' });
    confirmInvite();
    expect(await screen.findByText(/None of your connections are left/)).toBeTruthy();
    expect(mockApi.listInviteCandidates).toHaveBeenCalledTimes(2);
  });
});
