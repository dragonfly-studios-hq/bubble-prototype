import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';

import CreateBubble from '@/app/(signed-in)/create-bubble';
import { ideasFor } from '@/bubbles/names';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { createBubble: jest.fn(), createInviteLink: jest.fn(), inviteConnection: jest.fn(), listContacts: jest.fn() } }));
const mockApi = jest.mocked(api);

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
});

const pressCreate = () => fireEvent.press(screen.getByRole('button', { name: 'Create bubble' }));
const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);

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

describe('CreateBubble', () => {
  it('reuses one request id when the same form is retried', async () => {
    mockApi.createBubble.mockRejectedValueOnce(new BubbleError('network', 'Could not reach Bubble.'));
    mockApi.createBubble.mockResolvedValueOnce({ bubbleId: 'b-9' });
    render(<CreateBubble />);
    type('Bubble name', 'Brunch');
    pressCreate();
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach/);
    pressCreate();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/bubble/[id]', params: { id: 'b-9' } }));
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
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Summit Seekers', description: 'Hiking friends who love a Saturday trail' }));
  });

  it('lets you write your own name instead', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    render(<CreateBubble />);
    type('Description', 'Hiking friends who love a Saturday trail');
    fireEvent.press(await screen.findByRole('button', { name: 'Write my own name' }, { timeout: 2000 }));
    type('Bubble name', 'Sole Mates');
    pressCreate();
    await waitFor(() => expect(mockApi.createBubble).toHaveBeenCalledWith(expect.objectContaining({ name: 'Sole Mates' })));
  });

  it('searches connections, leaves out blocked people, and invites the ones you tick', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.inviteConnection.mockResolvedValue({ invitationId: 'i-1', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    expect(await screen.findByLabelText('Invite Mary')).toBeTruthy();
    expect(screen.queryByLabelText('Invite Blake')).toBeNull();
    type('Search your connections', 'car');
    expect(screen.queryByLabelText('Invite Mary')).toBeNull();
    fireEvent.press(screen.getByLabelText('Invite Cara'));
    type('Bubble name', 'Brunch');
    pressCreate();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/bubble/[id]', params: { id: 'b-1' } }));
    expect(mockApi.inviteConnection).toHaveBeenCalledTimes(1);
    expect(mockApi.inviteConnection).toHaveBeenCalledWith('b-1', cara.userId);
    expect(mockApi.createInviteLink).not.toHaveBeenCalled();
  });

  it('makes an invite link when asked and hands it over before opening the bubble', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.createInviteLink.mockResolvedValue({ invitationId: 'i-1', token: 'tok', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    fireEvent(screen.getByLabelText('Invite link'), 'valueChange', true);
    type('Bubble name', 'Brunch');
    pressCreate();
    expect(await screen.findByText('Your bubble is ready')).toBeTruthy();
    expect(mockApi.createInviteLink).toHaveBeenCalledWith('b-1');
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/bubble/[id]', params: { id: 'b-1' } });
  });

  it('keeps the bubble when an invitation fails, names who was missed, and retries only that person', async () => {
    mockApi.createBubble.mockResolvedValue({ bubbleId: 'b-1' });
    mockApi.inviteConnection.mockRejectedValueOnce(new BubbleError('network', 'Could not reach Bubble.'));
    mockApi.inviteConnection.mockResolvedValueOnce({ invitationId: 'i-2', expiresAt: '2030-01-01T00:00:00Z' });
    mockApi.inviteConnection.mockResolvedValueOnce({ invitationId: 'i-1', expiresAt: '2030-01-01T00:00:00Z' });
    render(<CreateBubble />);
    fireEvent.press(await screen.findByLabelText('Invite Mary'));
    fireEvent.press(screen.getByLabelText('Invite Cara'));
    type('Bubble name', 'Brunch');
    pressCreate();
    expect(await screen.findByText(/Couldn’t invite Mary: Could not reach/)).toBeTruthy();
    expect(screen.getByText(/Invited 1 person/)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Invited 2 people/)).toBeTruthy();
    expect(screen.queryByText(/Couldn’t invite/)).toBeNull();
    expect(mockApi.createBubble).toHaveBeenCalledTimes(1);
    expect(mockApi.inviteConnection).toHaveBeenCalledTimes(3);
    expect(mockApi.inviteConnection).toHaveBeenLastCalledWith('b-1', mary.userId);
  });
});
