import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Bubble, ChatMessage, ChatUpdate } from '@bubble/shared';

import { MessageActions } from '@/chat/MessageActions';
import { api, planAssist } from '@/lib/supabase';
import { themeOf } from '@/looks/looks';
import { draftFrom } from '@/updates/draft';
import { Offer } from '@/updates/Offer';
import { RatingSlider } from '@/updates/RatingSlider';
import { UpdateCard } from '@/updates/UpdateCard';

jest.mock('@/lib/supabase', () => ({
  api: { shareUpdate: jest.fn(), copyUpdate: jest.fn() },
  planAssist: { readUpdate: jest.fn() },
  media: { signedUrls: jest.fn().mockResolvedValue({}) },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
let mockBubbles: Bubble[] = [];
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: mockBubbles } }) }));

const mockApi = jest.mocked(api);
const mockAssist = jest.mocked(planAssist);
const look = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null } as const;
const bubble = (id: string, name: string): Bubble => ({ id, name, description: '', vibe: 'chill', look, role: 'member', invitations: [], inviteReplies: [], referrals: [], merge: null, members: [] });
const theme = themeOf('b-1', look);
const update: ChatUpdate = { postId: 'p-1', type: 'read', title: 'Dune', body: 'Sand everywhere', rating: 5, attachments: [] };
const message = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm-1', bubbleId: 'b-1', seq: 1, senderId: 'u-me', senderName: 'Ada', body: 'Dune', createdAt: '2030-01-01T00:00:00Z', replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, update, plan: null, attachments: [], ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockBubbles = [bubble('b-1', 'Supper'), bubble('b-2', 'Climbing'), bubble('b-3', 'Family')];
  mockAssist.readUpdate.mockResolvedValue(null);
});

describe('reading a message', () => {
  it.each([
    ['I read harry potter book today', 'read', 'Harry Potter', ''],
    ['i just finished reading the midnight library and loved it', 'read', 'The Midnight Library', 'Loved it'],
    ['we went to Lucali last night. The wait was an hour', 'went', 'Lucali', 'The wait was an hour'],
    ['Just watched dune, so good', 'watched', 'Dune', 'So good'],
    ['I made scallion pancakes this morning', 'cooked', 'Scallion pancakes', ''],
    ['I cooked some dumplings', 'cooked', 'Dumplings', ''],
    ['omg I had dinner at Marufuku', 'ate', 'Marufuku', ''],
    ['I ran 10k', 'ran', '10k', ''],
    ['I made a mug', 'made', 'A mug', ''],
    ['I visited the museum of modern art', 'went', 'The Museum of Modern Art', ''],
    ['I watched Pride and Prejudice', 'watched', 'Pride and Prejudice', ''],
  ])('%s', (text, type, title, body) => {
    expect(draftFrom(text)).toEqual({ type, title, body });
  });

  it.each(['', 'I read', 'did you read harry potter?', 'I read that wrong', 'I went to bed', 'I went to sleep', 'read this', 'I made it', 'I ran late', 'I ran into Sam', 'see you at 8', 'I read your message', 'I want to read Dune', 'I saw Sam today', 'he read Dune'])('says nothing about “%s”', (text) => {
    expect(draftFrom(text)).toBeNull();
  });
});

describe('making a card', () => {
  const clear = jest.fn();
  const onMade = jest.fn();
  const offer = (body: string) => <Offer bubble={bubble('b-1', 'Supper')} draft={{ body, files: [], clear }} onMade={onMade} theme={theme} />;

  it('is offered only when there is something to make, and fills itself in', async () => {
    mockApi.shareUpdate.mockResolvedValue(message());
    const { rerender } = render(offer('hello'));
    expect(screen.queryByRole('button')).toBeNull();
    rerender(offer('I read dune today'));
    fireEvent.press(screen.getByRole('button', { name: 'Spill it: make a card for Dune' }));
    expect(screen.getByLabelText('What it was').props.value).toBe('Dune');
    expect(screen.getByRole('radio', { name: 'Read' })).toBeSelected();
    expect(screen.getByText('Goes on the List under Books.')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Details'), 'Sand everywhere');
    fireEvent(screen.getByLabelText('Would you recommend it?'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(onMade).toHaveBeenCalledWith(message()));
    expect(mockApi.shareUpdate).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', type: 'read', title: 'Dune', body: 'Sand everywhere', rating: 3, mediaIds: [] }));
    expect(clear).toHaveBeenCalled();
  });

  it('takes the language model’s reading, but never over what you changed', async () => {
    mockAssist.readUpdate.mockResolvedValue({ type: 'watched', title: 'Dune: Part Two', body: '' });
    const first = render(offer('I read dune today'));
    fireEvent.press(screen.getByRole('button', { name: /Spill it/ }));
    expect(await screen.findByDisplayValue('Dune: Part Two')).toBeTruthy();
    first.unmount();
    render(offer('I read dune today'));
    fireEvent.press(screen.getByRole('button', { name: /Spill it/ }));
    fireEvent.changeText(screen.getByLabelText('What it was'), 'Dune Messiah');
    await waitFor(() => expect(mockAssist.readUpdate).toHaveBeenCalledTimes(2));
    expect(screen.getByDisplayValue('Dune Messiah')).toBeTruthy();
  });

  it('keeps the card and says why when it can’t be shared', async () => {
    mockApi.shareUpdate.mockRejectedValue(new Error('Could not reach'));
    render(offer('I read dune today'));
    fireEvent.press(screen.getByRole('button', { name: /Spill it/ }));
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(clear).not.toHaveBeenCalled();
  });
});

it('slides between Skip it and Love it, and can be cleared', () => {
  const onChange = jest.fn();
  render(<RatingSlider onChange={onChange} theme={theme} value={4} />);
  const strip = screen.getByLabelText('Would you recommend it?');
  fireEvent(strip, 'layout', { nativeEvent: { layout: { width: 328 } } });
  fireEvent(strip, 'responderGrant', { nativeEvent: { locationX: 0 } });
  fireEvent(strip, 'responderMove', { nativeEvent: { locationX: 400 } });
  fireEvent.press(screen.getByRole('button', { name: 'Clear your rating' }));
  expect(onChange.mock.calls).toEqual([[1], [5], [null]]);
});

it('shows what it was, the words and the rating', () => {
  render(<UpdateCard name="Mary" onHold={jest.fn()} theme={theme} update={update} />);
  expect(screen.getByRole('button', { name: 'Mary: I read Dune. Sand everywhere. Love it' })).toBeTruthy();
});

describe('sharing a card on', () => {
  const actions = (menu: ChatMessage) => ({ problem: null, menu, setMenu: jest.fn(), react: jest.fn(), confirmDelete: jest.fn() });

  it('is only for whoever made it', () => {
    const { rerender } = render(<MessageActions actions={actions(message({ senderId: 'u-mary' }))} bubble={bubble('b-1', 'Supper')} userId="u-me" />);
    expect(screen.queryByText('Share to other bubbles')).toBeNull();
    rerender(<MessageActions actions={actions(message({ update: null }))} bubble={bubble('b-1', 'Supper')} userId="u-me" />);
    expect(screen.queryByText('Share to other bubbles')).toBeNull();
  });

  it('goes to the bubbles you pick, and only retries what failed', async () => {
    mockApi.copyUpdate.mockResolvedValueOnce(message()).mockRejectedValueOnce(new Error('Choose a bubble that doesn’t have it yet.'));
    render(<MessageActions actions={actions(message())} bubble={bubble('b-1', 'Supper')} userId="u-me" />);
    fireEvent.press(screen.getByText('Share to other bubbles'));
    expect(screen.queryByRole('checkbox', { name: 'Supper' })).toBeNull();
    fireEvent.press(await screen.findByRole('checkbox', { name: 'Climbing' }));
    fireEvent.press(screen.getByRole('checkbox', { name: 'Family' }));
    fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    expect(await screen.findByText('Family already has it.')).toBeTruthy();
    expect(mockApi.copyUpdate.mock.calls.map(([input]) => input.bubbleId)).toEqual(['b-2', 'b-3']);
    expect(screen.getByRole('checkbox', { name: 'Climbing' })).toBeDisabled();
  });
});
