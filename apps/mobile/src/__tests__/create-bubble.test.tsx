import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';
import { Share } from 'react-native';

import CreateBubble from '@/app/(signed-in)/create-bubble';
import { ideasFor } from '@/bubbles/names';
import { api } from '@/lib/supabase';
import { pickPhoto } from '@/media/pick';
import { transferFile } from '@/media/transfer';

jest.mock('@/lib/supabase', () => ({ api: { createBubble: jest.fn(), createInviteLink: jest.fn(), inviteConnection: jest.fn(), listContacts: jest.fn(), setBubbleLook: jest.fn() } }));
const mockApi = jest.mocked(api);
jest.mock('@/media/pick', () => ({ pickPhoto: jest.fn() }));
jest.mock('@/media/transfer', () => ({ transferFile: jest.fn() }));
const mockPick = jest.mocked(pickPhoto);
const mockTransfer = jest.mocked(transferFile);
const photo = { uri: 'file:///cover.jpg', contentType: 'image/jpeg', byteSize: 1000, durationMs: null, width: 800, height: 600 } as const;

const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, back: mockBack, push: jest.fn() }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockRefresh = jest.fn();
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ refresh: mockRefresh }) }));

const mary = { userId: '22222222-2222-4222-8222-222222222222', displayName: 'Mary', bubbles: ['Hiking'], blockedByMe: false };
const cara = { userId: '33333333-3333-4333-8333-333333333333', displayName: 'Cara', bubbles: ['Book Club'], blockedByMe: false };
const blocked = { userId: '44444444-4444-4444-8444-444444444444', displayName: 'Blake', bubbles: [], blockedByMe: true };
const REQUEST = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.listContacts.mockResolvedValue([mary, cara, blocked]);
  mockApi.createInviteLink.mockResolvedValue({ invitationId: 'i-1', token: 'tok', expiresAt: '2030-01-01T00:00:00Z' });
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const describeIt = () => type('Description', 'Hiking friends who love a Saturday trail');
const pickName = async (name = 'Summit Seekers') => fireEvent.press(await screen.findByRole('button', { name: `Name it ${name}` }, { timeout: 2000 }));
// Gets to the cover step with a name picked.
const toCover = async () => {
  describeIt();
  await pickName();
  press('Next');
  press('Next');
};
const toInvite = async () => {
  await toCover();
  press('Create bubble');
  await screen.findByText('Bring your people in');
};

describe('name ideas', () => {
  it('gives three themed names, a fresh set on shuffle, and nothing for a tiny description', () => {
    const first = ideasFor('Hiking friends who love a Saturday trail');
    expect(first).toEqual(['Trailheads', 'Summit Seekers', 'Boots & Brews']);
    expect(ideasFor('Hiking friends who love a Saturday trail', 1)).not.toEqual(first);
    expect(ideasFor('Hiking friends who love a Saturday trail', 1)).toHaveLength(3);
    expect(ideasFor('hi')).toEqual([]);
  });

  it('falls back to the main word of an unfamiliar description', () => {
    expect(ideasFor('Fermenting kombucha together')[0]).toBe('Fermenting Club');
  });
});

describe('CreateBubble slides', () => {
  it('starts on the description and will not go on until the bubble has a name', async () => {
    render(<CreateBubble />);
    expect(screen.getByText('What’s your bubble about?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show other names' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    describeIt();
    await pickName();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('can use the description as the name, but only while it is short enough', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    type('Description', 'x'.repeat(61));
    await screen.findByRole('button', { name: 'Show other names' }, { timeout: 2000 });
    expect(screen.queryByRole('button', { name: 'Use description as name' })).toBeNull();
    type('Description', 'Book club');
    fireEvent.press(await screen.findByRole('button', { name: 'Use description as name' }));
    press('Next');
    press('Next');
    press('Create bubble');
    await waitFor(() => expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Book club', description: 'Book club' })));
  });

  it('takes a name you write yourself over the suggestions, and an idea over your own', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    describeIt();
    await pickName();
    type('Write my own name', 'Sole Mates');
    expect(screen.getByRole('button', { name: 'Name it Summit Seekers' })).toHaveProp('accessibilityState', { selected: false });
    fireEvent.press(screen.getByRole('button', { name: 'Name it Trailheads' }));
    expect(screen.getByLabelText('Write my own name').props.value).toBe('');
    type('Write my own name', 'Sole Mates');
    press('Next');
    press('Next');
    press('Create bubble');
    await waitFor(() => expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Sole Mates' })));
  });

  it('goes back a step without losing what was entered, and closes from the first three', async () => {
    render(<CreateBubble />);
    describeIt();
    await pickName();
    press('Next');
    expect(screen.getByText('What’s the vibe?')).toBeTruthy();
    press('Back');
    expect(screen.getByLabelText('Description').props.value).toBe('Hiking friends who love a Saturday trail');
    press('Close');
    expect(mockBack).toHaveBeenCalled();
  });

  it('creates a Society bubble, with the cover colour chosen, and then asks who to invite', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    describeIt();
    await pickName();
    press('Next');
    press('Society');
    press('Next');
    press('Lagoon cover');
    expect(mockApi.createBubble).not.toHaveBeenCalled();
    press('Create bubble');
    expect(await screen.findByText('Bring your people in')).toBeTruthy();
    expect(mockApi.createBubble).toHaveBeenCalledWith({ name: 'Summit Seekers', description: 'Hiking friends who love a Saturday trail', vibe: 'society', requestId: REQUEST });
    expect(mockApi.setBubbleLook).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', theme: 'lagoon', cover: null }));
    expect(mockRefresh).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('reuses one request id when creating is tried again after a failure', async () => {
    mockApi.createBubble.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    mockApi.createBubble.mockResolvedValueOnce({ bubbleId: 'b-9' });
    render(<CreateBubble />);
    await toCover();
    press('Create bubble');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach/);
    press('Create bubble');
    await screen.findByText('Bring your people in');
    expect(mockApi.createBubble.mock.calls.map(([input]) => input.requestId)).toEqual([REQUEST, REQUEST]);
  });

  it('uploads a photo from the album and makes it the cover', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
    mockTransfer.mockResolvedValue({ mediaId: '55555555-5555-4555-8555-555555555555' } as Awaited<ReturnType<typeof transferFile>>);
    render(<CreateBubble />);
    await toCover();
    press('Add from photos');
    expect(await screen.findByLabelText('Cover photo preview')).toBeTruthy();
    press('Create bubble');
    await screen.findByText('Bring your people in');
    expect(mockTransfer).toHaveBeenCalledWith('b-1', photo, expect.any(String), null, expect.any(Function));
    expect(mockApi.setBubbleLook).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', cover: 'photo', photoId: '55555555-5555-4555-8555-555555555555' }));
  });

  it('stays on the cover when the photo fails, and tries the same bubble again', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
    mockTransfer.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    mockTransfer.mockResolvedValueOnce({ mediaId: '55555555-5555-4555-8555-555555555555' } as Awaited<ReturnType<typeof transferFile>>);
    render(<CreateBubble />);
    await toCover();
    press('Add from photos');
    await screen.findByLabelText('Cover photo preview');
    press('Create bubble');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Your bubble is made, but the cover didn’t save: Could not reach/);
    press('Create bubble');
    await screen.findByText('Bring your people in');
    expect(mockTransfer).toHaveBeenCalledTimes(2);
    expect(mockApi.createBubble.mock.calls.every(([input]) => input.requestId === REQUEST)).toBe(true);
  });

  it('invites connections one by one, leaving out blocked people, and opens the bubble when done', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.inviteConnection.mockResolvedValue({ invitationId: 'i-1', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    await toInvite();
    await screen.findByLabelText('Search your connections');
    type('Search your connections', 'b');
    expect(screen.queryByLabelText('Invite Blake')).toBeNull();
    type('Search your connections', 'car');
    fireEvent.press(screen.getByLabelText('Invite Cara'));
    press('Send invites (1)');
    expect(await screen.findByText(/Invited 1 person/)).toBeTruthy();
    expect(mockApi.inviteConnection).toHaveBeenCalledWith('b-1', cara.userId);
    press('Done');
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: 'b-1' } });
  });

  it('names who was missed and keeps only them picked for another try', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.inviteConnection.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    mockApi.inviteConnection.mockResolvedValue({ invitationId: 'i-2', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    await toInvite();
    await screen.findByLabelText('Search your connections');
    for (const [search, label] of [['mar', 'Invite Mary'], ['car', 'Invite Cara']] as const) {
      type('Search your connections', search);
      fireEvent.press(await screen.findByLabelText(label));
    }
    press('Send invites (2)');
    expect(await screen.findByText(/Couldn’t invite Mary: Could not reach/)).toBeTruthy();
    expect(screen.getByText(/Invited 1 person/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send invites (1)' })).toBeEnabled());
    press('Send invites (1)');
    expect(await screen.findByText(/Invited 2 people/)).toBeTruthy();
    expect(screen.queryByText(/Couldn’t invite/)).toBeNull();
    expect(mockApi.inviteConnection).toHaveBeenLastCalledWith('b-1', mary.userId);
    expect(mockApi.createBubble).toHaveBeenCalledTimes(1);
  });

  it('shares a fresh invite link each time it is asked for', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    render(<CreateBubble />);
    await toInvite();
    press('Share invite link');
    await waitFor(() => expect(share).toHaveBeenCalledWith({ message: 'Join Summit Seekers on bubbled: bubble://invite/tok' }));
    expect(mockApi.createInviteLink).toHaveBeenCalledWith('b-1');
    await act(async () => press('Share invite link'));
    expect(mockApi.createInviteLink).toHaveBeenCalledTimes(2);
  });
});
