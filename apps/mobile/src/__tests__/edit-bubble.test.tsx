import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError } from '@bubble/shared';

import EditBubble from '@/app/(signed-in)/edit-bubble/[id]';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { updateBubbleDetails: jest.fn() } }));
const mockApi = jest.mocked(api);

const BUBBLE_ID = '11111111-1111-4111-8111-111111111111';
const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => `redirect:${href}`,
  useLocalSearchParams: () => ({ id: '11111111-1111-4111-8111-111111111111' }),
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));
const mockRefresh = jest.fn();
let mockRole = 'admin';
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({
    refresh: mockRefresh,
    account: { bubbles: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Book Club', description: 'Pages and wine', vibe: 'chill', role: mockRole }] },
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = 'admin';
});

describe('EditBubble', () => {
  it('starts from what the bubble has and keeps Save off until something changes', () => {
    render(<EditBubble />);
    expect(screen.getByLabelText('Bubble name').props.value).toBe('Book Club');
    expect(screen.getByLabelText('Description').props.value).toBe('Pages and wine');
    expect(screen.getByRole('button', { name: 'Chill' }).props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mockApi.updateBubbleDetails).not.toHaveBeenCalled();
  });

  it('saves the new name, description and vibe, then goes back', async () => {
    mockApi.updateBubbleDetails.mockResolvedValue({ name: 'Page Turners', description: 'Books', vibe: 'society' });
    render(<EditBubble />);
    fireEvent.changeText(screen.getByLabelText('Bubble name'), 'Page Turners');
    fireEvent.changeText(screen.getByLabelText('Description'), 'Books');
    fireEvent.press(screen.getByRole('button', { name: 'Society' }));
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.updateBubbleDetails).toHaveBeenCalledWith({ bubbleId: BUBBLE_ID, name: 'Page Turners', description: 'Books', vibe: 'society' });
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('shows why a save failed and stays on the page', async () => {
    mockApi.updateBubbleDetails.mockRejectedValue(new BubbleError('forbidden', 'Only a bubble admin can edit its details.'));
    render(<EditBubble />);
    fireEvent.changeText(screen.getByLabelText('Bubble name'), 'Page Turners');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Only a bubble admin/);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('sends the cover change to Make it yours', () => {
    render(<EditBubble />);
    fireEvent.press(screen.getByRole('button', { name: 'Change cover photo' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/customise/[id]', params: { id: BUBBLE_ID } });
  });

  it('sends a plain member home', () => {
    mockRole = 'member';
    render(<EditBubble />);
    expect(screen.queryByLabelText('Bubble name')).toBeNull();
  });
});
