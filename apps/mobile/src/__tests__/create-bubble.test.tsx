import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';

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
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, push: jest.fn() }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }));
const mockRefresh = jest.fn();
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ refresh: mockRefresh }) }));

const mary = { userId: '22222222-2222-4222-8222-222222222222', displayName: 'Mary', bubbles: ['Hiking'], blockedByMe: false };
const cara = { userId: '33333333-3333-4333-8333-333333333333', displayName: 'Cara', bubbles: ['Book Club'], blockedByMe: false };
const blocked = { userId: '44444444-4444-4444-8444-444444444444', displayName: 'Blake', bubbles: [], blockedByMe: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.listContacts.mockResolvedValue([mary, cara, blocked]);
  mockApi.createInviteLink.mockResolvedValue({ invitationId: 'i-1', token: 'tok', expiresAt: '2030-01-01T00:00:00Z' });
});

// Every new bubble gets an invite link, so the hand-over screen always comes before the bubble opens.
const finish = async () => {
  fireEvent.press(await screen.findByRole('button', { name: 'Done' }));
};

const pressCreate = () => fireEvent.press(screen.getByRole('button', { name: 'Create bubble' }));
const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
const nameYourBubble = async (text: string) => {
  type('Description', 'Hiking friends who love a Saturday trail');
  await screen.findByRole('button', { name: 'Name it Summit Seekers' }, { timeout: 2000 });
  type('Write my own name', text);
};
const invitePerson = async (search: string, label: string) => {
  await screen.findByLabelText('Search your connections');
  type('Search your connections', search);
  fireEvent.press(await screen.findByLabelText(label));
};

describe('name ideas', () => {
  it('gives three themed names, a fresh set on shuffle, and nothing for a tiny description', () => {
    const first = ideasFor('Hiking friends who love a Saturday trail');
    expect(first).toEqual(['Trailheads', 'Summit Seekers', 'Boots & Brews']);
    expect(ideasFor('Hiking friends who love a Saturday trail', 1)).not.toEqual(first);
    expect(ideasFor('Hiking friends who love a Saturday trail', 1)).toHaveLength(3);
    expect(ideasFor('hi')).toEqual([]);
  });

  it('has ideas from the first short word, with a theme of its own when there is one', () => {
    expect(ideasFor('gym')).toContain('Pace Setters');
    expect(ideasFor('friday football')).toContain('Home Team');
  });

  it('falls back to the main word of an unfamiliar description', () => {
    expect(ideasFor('Fermenting kombucha together')[0]).toBe('Fermenting Club');
  });
});

describe('CreateBubble', () => {
  it('reuses one request id when the same form is retried', async () => {
    mockApi.createBubble.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    mockApi.createBubble.mockResolvedValueOnce({ bubbleId: 'b-9' });
    render(<CreateBubble />);
    await nameYourBubble('Brunch');
    pressCreate();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach/);
    pressCreate();
    await finish();
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: 'b-9' } });
    const ids = mockApi.createBubble.mock.calls.map(([input]) => input.requestId);
    expect(ids).toEqual(['11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111']);
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('asks for a name before calling the server', () => {
    render(<CreateBubble />);
    pressCreate();
    expect(screen.getByRole('alert')).toHaveTextContent(/bubble name/);
    expect(mockApi.createBubble).not.toHaveBeenCalled();
  });

  it('suggests names from the description and creates with the one you pick', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    type('Description', 'Hiking friends who love a Saturday trail');
    fireEvent.press(await screen.findByRole('button', { name: 'Name it Summit Seekers' }, { timeout: 2000 }));
    pressCreate();
    await finish();
    expect(mockReplace).toHaveBeenCalled();
    expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Summit Seekers', description: 'Hiking friends who love a Saturday trail', vibe: 'chill' }));
  });

  it('creates a Society bubble when you pick that vibe', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    type('Description', 'Hiking friends who love a Saturday trail');
    fireEvent.press(await screen.findByRole('button', { name: 'Name it Summit Seekers' }, { timeout: 2000 }));
    fireEvent.press(screen.getByRole('button', { name: 'Society' }));
    pressCreate();
    await finish();
    expect(mockReplace).toHaveBeenCalled();
    expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ vibe: 'society' }));
  });

  it('keeps the name you picked while you go on typing', async () => {
    render(<CreateBubble />);
    type('Description', 'hiking');
    fireEvent.press(await screen.findByRole('button', { name: 'Name it Summit Seekers' }));
    type('Description', 'board games');
    expect(await screen.findByRole('button', { name: 'Name it Game Night Gang' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Name it Summit Seekers' })).toHaveProp('accessibilityState', { selected: true });
  });

  it('shows no name ideas until there is a description', () => {
    render(<CreateBubble />);
    expect(screen.queryByLabelText('Write my own name')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show other names' })).toBeNull();
  });

  it('lets you type your own name in its own box while the ideas stay', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    await nameYourBubble('Sole Mates');
    expect(screen.getByRole('button', { name: 'Name it Summit Seekers' })).toBeTruthy();
    expect(screen.getByLabelText('Write my own name').props.value).toBe('Sole Mates');
    pressCreate();
    await waitFor(() => expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Sole Mates' })));
  });

  it('swaps your typed name for an idea you tap, and empties the box', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    await nameYourBubble('Sole Mates');
    fireEvent.press(screen.getByRole('button', { name: 'Name it Summit Seekers' }));
    expect(screen.getByLabelText('Write my own name').props.value).toBe('');
    pressCreate();
    await waitFor(() => expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Summit Seekers' })));
  });

  it('lists no connections until you search, leaves out blocked people, and pins who you add', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.inviteConnection.mockResolvedValue({ invitationId: 'i-1', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    await screen.findByLabelText('Search your connections');
    expect(screen.queryByLabelText('Invite Mary')).toBeNull();
    type('Search your connections', 'b');
    expect(screen.queryByLabelText('Invite Blake')).toBeNull();
    type('Search your connections', 'car');
    expect(screen.queryByLabelText('Invite Mary')).toBeNull();
    fireEvent.press(screen.getByLabelText('Invite Cara'));
    expect(screen.getByLabelText('Remove Cara')).toBeTruthy();
    expect(screen.queryByLabelText('Invite Cara')).toBeNull();
    await nameYourBubble('Brunch');
    pressCreate();
    await finish();
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: 'b-1' } });
    expect(mockApi.inviteConnection).toHaveBeenCalledTimes(1);
    expect(mockApi.inviteConnection).toHaveBeenCalledWith('b-1', cara.userId);
    expect(mockApi.createInviteLink).toHaveBeenCalledWith('b-1');
  });

  it('removes a pinned person with a tap', async () => {
    render(<CreateBubble />);
    await invitePerson('mar', 'Invite Mary');
    fireEvent.press(screen.getByLabelText('Remove Mary'));
    expect(screen.queryByLabelText('Remove Mary')).toBeNull();
  });

  it('makes an invite link without being asked and hands it over before opening the bubble', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    expect(screen.queryByLabelText('Invite link')).toBeNull();
    await nameYourBubble('Brunch');
    pressCreate();
    expect(await screen.findByText('Your bubble is ready')).toBeTruthy();
    expect(mockApi.createInviteLink).toHaveBeenCalledWith('b-1');
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: 'b-1' } });
  });

  it('keeps the bubble when an invitation fails, names who was missed, and retries only that person', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.inviteConnection.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    mockApi.inviteConnection.mockResolvedValueOnce({ invitationId: 'i-2', expiresAt: '2030-01-01T00:00:00Z' });
    mockApi.inviteConnection.mockResolvedValueOnce({ invitationId: 'i-1', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    await invitePerson('mar', 'Invite Mary');
    await invitePerson('car', 'Invite Cara');
    await nameYourBubble('Brunch');
    pressCreate();
    expect(await screen.findByText(/Couldn’t invite Mary: Could not reach/)).toBeTruthy();
    expect(screen.getByText(/Invited 1 person/)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Invited 2 people/)).toBeTruthy();
    expect(screen.queryByText(/Couldn’t invite/)).toBeNull();
    expect(mockApi.createBubble).toHaveBeenCalledTimes(1);
    expect(mockApi.inviteConnection).toHaveBeenCalledTimes(3);
    expect(mockApi.inviteConnection).toHaveBeenLastCalledWith('b-1', mary.userId);
    // The link made the first time is still there after the retry.
    expect(mockApi.createInviteLink).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('uploads a chosen cover photo and makes it the cover once the bubble exists', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
    mockTransfer.mockResolvedValue({ mediaId: '55555555-5555-4555-8555-555555555555' } as Awaited<ReturnType<typeof transferFile>>);
    render(<CreateBubble />);
    fireEvent.press(screen.getByRole('button', { name: 'Add a cover photo' }));
    expect(await screen.findByLabelText('Cover photo preview')).toBeTruthy();
    await nameYourBubble('Brunch');
    pressCreate();
    await finish();
    expect(mockTransfer).toHaveBeenCalledWith('b-1', photo, expect.any(String), null, expect.any(Function));
    expect(mockApi.setBubbleLook).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', cover: 'photo', photoId: '55555555-5555-4555-8555-555555555555' }));
  });

  it('keeps the bubble when the cover photo fails and retries only the photo', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
    mockTransfer.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    mockTransfer.mockResolvedValueOnce({ mediaId: '55555555-5555-4555-8555-555555555555' } as Awaited<ReturnType<typeof transferFile>>);
    render(<CreateBubble />);
    fireEvent.press(screen.getByRole('button', { name: 'Add a cover photo' }));
    await screen.findByLabelText('Cover photo preview');
    await nameYourBubble('Brunch');
    pressCreate();
    expect(await screen.findByText(/Couldn’t set the cover photo: Could not reach/)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockApi.setBubbleLook).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await waitFor(() => expect(screen.queryByText(/Couldn’t set the cover photo/)).toBeNull(), { timeout: 3000 });
    expect(mockTransfer).toHaveBeenCalledTimes(2);
    expect(mockApi.createBubble).toHaveBeenCalledTimes(1);
    expect(mockApi.createInviteLink).toHaveBeenCalledTimes(1);
  });

  it('lets you remove the photo before creating', async () => {
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
    render(<CreateBubble />);
    fireEvent.press(screen.getByRole('button', { name: 'Add a cover photo' }));
    await screen.findByLabelText('Cover photo preview');
    fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
    expect(screen.queryByLabelText('Cover photo preview')).toBeNull();
  });
});
