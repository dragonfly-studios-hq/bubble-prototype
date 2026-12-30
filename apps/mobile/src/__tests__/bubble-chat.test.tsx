import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, FlatList } from 'react-native';
import { BubbleError, type Bubble, type ChatMessage, type ChatPage } from '@bubble/shared';

import Customise from '@/app/(signed-in)/customise/[id]';
import BubbleScreen from '@/app/(signed-in)/feed/[id]';
import { chatTime, joinPages, rowsOf } from '@/chat/rules';
import { api, media } from '@/lib/supabase';
import { THEMES, themeOf } from '@/looks/looks';
import { pickPhoto } from '@/media/pick';
import { reportKind } from '@/safety/rules';

jest.mock('@/lib/supabase', () => ({
  api: {
    getChat: jest.fn(), sendChat: jest.fn(), markChatRead: jest.fn(), deleteChatMessage: jest.fn(), setChatReaction: jest.fn(), report: jest.fn(),
    listBubbleActivity: jest.fn(), markBubbleSeen: jest.fn(), listFeed: jest.fn(), listEvents: jest.fn(),
    setBubbleLook: jest.fn(), beginUpload: jest.fn(), listQuestions: jest.fn(),
  },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn(), pickPhoto: jest.fn() }));
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = { id: 'b-1' };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: (...args: unknown[]) => mockPush(...args), back: () => mockBack(), replace: jest.fn(), canGoBack: () => true };
  return {
    useRouter: () => router,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
    Redirect: () => null,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));
const mockRefresh = jest.fn();
let mockBubbles: Bubble[] = [];
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: mockBubbles }, refresh: mockRefresh }) }));

const mockApi = jest.mocked(api);
const look = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null } as const;
const bubble = (role: 'admin' | 'member'): Bubble => ({
  id: 'b-1', name: 'Supper', description: '', vibe: 'chill', look, role, invitations: [], inviteReplies: [], referrals: [], merge: null,
  members: [{ userId: 'u-me', displayName: 'Ada', role }, { userId: 'u-mary', displayName: 'Mary', role: 'member' }],
});
const message = (seq: number, overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m-${seq}`, bubbleId: 'b-1', seq, senderId: 'u-mary', senderName: 'Mary', body: `line ${seq}`,
  createdAt: new Date(2030, 0, 1, 12, seq).toISOString(), replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, update: null, plan: null, attachments: [], ...overrides,
});
const page = (messages: ChatMessage[], overrides: Partial<ChatPage> = {}): ChatPage => ({ messages, nextBefore: null, newestSeq: messages[0]?.seq ?? 0, readSeq: 0, unread: 0, ...overrides });

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: 'b-1' };
  mockBubbles = [bubble('member')];
  mockApi.listBubbleActivity.mockResolvedValue([]);
  mockApi.markBubbleSeen.mockResolvedValue(undefined as never);
  mockApi.markChatRead.mockResolvedValue(0);
  mockApi.getChat.mockResolvedValue(page([message(1)]));
  mockApi.listQuestions.mockResolvedValue([]);
});

const hold = async (name: RegExp) => fireEvent(await screen.findByRole('button', { name }), 'longPress');

describe('chat rules', () => {
  it('drops messages deleted meanwhile, keeps older pages, and never hides a gap', () => {
    const shown = [4, 3, 2, 1].map((n) => message(n));
    expect(joinPages(shown, [message(5), message(3)], false)).toMatchObject({ keptOlder: true });
    expect(joinPages(shown, [message(5), message(3)], false).messages.map((m) => m.seq)).toEqual([5, 3, 2, 1]);
    expect(joinPages(shown, [message(5), message(3)], true).messages.map((m) => m.seq)).toEqual([5, 3]);
    expect(joinPages(shown, [message(90), message(80)], false).messages.map((m) => m.seq)).toEqual([90, 80]);
    expect(joinPages(shown, [], true).messages).toEqual([]);
  });

  it('names a run once and shows a time only after a pause', () => {
    const rows = rowsOf([message(41), message(3, { senderId: 'u-me' }), message(2), message(1)], new Date(2030, 0, 1, 13));
    expect(rows.map((r) => [r.message.seq, r.first, r.last, r.time])).toEqual([
      [41, true, true, '12:41 PM'],
      [3, true, true, null],
      [2, false, true, null],
      [1, true, false, '12:01 PM'],
    ]);
  });

  it('says the day once it is not today', () => {
    const now = new Date(2030, 0, 10, 9);
    expect(chatTime(new Date(2030, 0, 9, 23, 5).toISOString(), now)).toBe('Yesterday 11:05 PM');
    expect(chatTime(new Date(2030, 0, 7, 8).toISOString(), now)).toBe('Mon 8:00 AM');
    expect(chatTime(new Date(2029, 11, 1, 8).toISOString(), now)).toBe('Dec 1, 8:00 AM');
  });

  it('gives an unstyled bubble the same theme every time, and respects a chosen one', () => {
    expect(themeOf('b-1', look)).toBe(themeOf('b-1', look));
    expect(themeOf('b-1', { ...look, theme: 'cherry' }).key).toBe('cherry');
    expect(reportKind({ chatMessageId: 'm' })).toBe('chat message');
  });
});

describe('a bubble’s chat', () => {
  it('is only the chat, with everything else behind the name', async () => {
    mockApi.getChat.mockResolvedValue(page([message(1)]));
    render(<BubbleScreen />);
    await screen.findByText('line 1');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    fireEvent.press(screen.getByRole('button', { name: 'Supper. Members, List, plans and Lore' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/bubble/[id]', params: { id: 'b-1' } });
  });

  it('opens on the chat and marks it read', async () => {
    mockApi.getChat.mockResolvedValue(page([message(2), message(1)]));
    render(<BubbleScreen />);
    expect(await screen.findByText('line 2')).toBeTruthy();
    expect(screen.getAllByText('Mary')).toHaveLength(1);
    await waitFor(() => expect(mockApi.markChatRead).toHaveBeenCalledWith('b-1', 2));
    expect(mockApi.markBubbleSeen).not.toHaveBeenCalled();
  });

  it('keeps the words and the request id when sending fails', async () => {
    mockApi.sendChat.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValue(message(2, { senderId: 'u-me', body: 'On my way' }));
    render(<BubbleScreen />);
    await screen.findByText('line 1');
    fireEvent.changeText(screen.getByLabelText('Message Supper'), 'On my way');
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    expect(screen.getByLabelText('Message Supper').props.value).toBe('On my way');
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('On my way')).toBeTruthy();
    const [first, second] = mockApi.sendChat.mock.calls.map(([input]) => input);
    expect(second).toEqual(first);
    expect(screen.getByLabelText('Message Supper').props.value).toBe('');
  });

  it('opens a thread to answer, and quotes a message that is gone as gone', async () => {
    mockApi.getChat.mockResolvedValue(page([message(2, { replyTo: { id: null, senderName: null, excerpt: null } }), message(1)]));
    render(<BubbleScreen />);
    expect(await screen.findByText('A message that’s no longer here')).toBeTruthy();
    await hold(/line 1$/);
    fireEvent.press(screen.getByRole('button', { name: 'Reply in a thread' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/thread/[messageId]', params: { messageId: 'm-1', bubbleId: 'b-1' } });
  });

  it('says how many replies a message has, and clears the count of what was said in threads', async () => {
    const thread = { count: 2, lastAt: new Date(2030, 0, 1, 13).toISOString(), people: [{ userId: 'u-me', displayName: 'Ada' }] };
    mockApi.getChat.mockResolvedValue(page([message(1, { thread })], { newestSeq: 3 }));
    render(<BubbleScreen />);
    fireEvent.press(await screen.findByRole('button', { name: /^2 replies, last .* Open the thread$/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/thread/[messageId]', params: { messageId: 'm-1', bubbleId: 'b-1' } });
    await waitFor(() => expect(mockApi.markChatRead).toHaveBeenCalledWith('b-1', 3));
  });

  it('reacts from the menu and takes it back with a tap', async () => {
    mockApi.setChatReaction.mockResolvedValueOnce([{ reaction: 'love', count: 1, mine: true }]).mockResolvedValue([]);
    render(<BubbleScreen />);
    await hold(/line 1$/);
    fireEvent.press(screen.getByRole('button', { name: 'React with Love' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Love, 1, you reacted' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Love, 1, you reacted' }) === null).toBe(true));
    expect(mockApi.setChatReaction).toHaveBeenLastCalledWith('m-1', 'love', false);
  });

  it('reacts with a word from the menu, shows it as text, and takes it back with a tap', async () => {
    mockApi.setChatReaction.mockResolvedValueOnce([{ reaction: 'lets_go', count: 2, mine: true }, { reaction: 'love', count: 1, mine: false }]).mockResolvedValue([]);
    render(<BubbleScreen />);
    await hold(/line 1$/);
    fireEvent.press(screen.getByRole('button', { name: 'React with let’s go' }));
    expect(mockApi.setChatReaction).toHaveBeenCalledWith('m-1', 'lets_go', true);
    fireEvent.press(await screen.findByRole('button', { name: 'let’s go, 2, you reacted' }));
    await waitFor(() => expect(mockApi.setChatReaction).toHaveBeenLastCalledWith('m-1', 'lets_go', false));
  });

  it('opens the emoji list from the + and reacts with any emoji', async () => {
    mockApi.setChatReaction.mockResolvedValue([{ reaction: '🔥', count: 1, mine: true }]);
    render(<BubbleScreen />);
    await hold(/line 1$/);
    expect(screen.getByRole('button', { name: 'React with Wow' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'More emoji' }));
    expect(screen.queryByRole('button', { name: 'Reply in a thread' })).toBeNull();
    fireEvent.press(screen.getAllByRole('button', { name: 'React with 🔥' })[0]!);
    expect(mockApi.setChatReaction).toHaveBeenCalledWith('m-1', '🔥', true);
    expect(await screen.findByRole('button', { name: '🔥, 1, you reacted' })).toBeTruthy();
    await hold(/line 1$/);
    expect(screen.getByRole('button', { name: 'Take back 🔥' })).toBeTruthy();
  });

  it('keeps the six familiar emoji under their own names when picked from the full list', async () => {
    mockApi.setChatReaction.mockResolvedValue([]);
    render(<BubbleScreen />);
    await hold(/line 1$/);
    fireEvent.press(screen.getByRole('button', { name: 'More emoji' }));
    fireEvent.press(screen.getAllByRole('button', { name: 'React with Like' })[0]!);
    expect(mockApi.setChatReaction).toHaveBeenCalledWith('m-1', 'like', true);
  });

  it('opens every word from the second +, goes back, and reacts with one', async () => {
    mockApi.setChatReaction.mockResolvedValue([{ reaction: 'goated', count: 1, mine: true }]);
    render(<BubbleScreen />);
    await hold(/line 1$/);
    expect(screen.queryByRole('button', { name: 'React with goated' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'More reactions' }));
    fireEvent.press(screen.getByRole('button', { name: 'Back to the menu' }));
    expect(screen.getByRole('button', { name: 'More reactions' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'More reactions' }));
    fireEvent.press(screen.getByRole('button', { name: 'React with goated' }));
    expect(mockApi.setChatReaction).toHaveBeenCalledWith('m-1', 'goated', true);
  });

  it('lets members report but not delete, and hosts delete after confirming', async () => {
    const view = render(<BubbleScreen />);
    await hold(/line 1$/);
    expect(screen.queryByRole('button', { name: 'Delete for everyone' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Report' }));
    expect(screen.getByText('Report this chat message')).toBeTruthy();
    view.unmount();

    mockBubbles = [bubble('admin')];
    mockApi.deleteChatMessage.mockResolvedValue(undefined);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<BubbleScreen />);
    await hold(/line 1$/);
    fireEvent.press(screen.getByRole('button', { name: 'Delete for everyone' }));
    expect(mockApi.deleteChatMessage).not.toHaveBeenCalled();
    await act(async () => alert.mock.calls[0]![2]!.find((b) => b.text === 'Delete')!.onPress!());
    expect(mockApi.deleteChatMessage).toHaveBeenCalledWith('m-1');
    expect(screen.queryByText('line 1')).toBeNull();
  });

  it('loads older messages when scrolled back', async () => {
    mockApi.getChat.mockResolvedValueOnce(page([message(9)], { nextBefore: 9 })).mockResolvedValue(page([message(8)]));
    render(<BubbleScreen />);
    await screen.findByText('line 9');
    await act(async () => screen.UNSAFE_getByType(FlatList).props.onEndReached());
    expect(mockApi.getChat).toHaveBeenLastCalledWith('b-1', { before: 9 });
    expect(await screen.findByText('line 8')).toBeTruthy();
  });

  it('offers a retry when it cannot load, and reloads the account when the bubble is gone', async () => {
    mockApi.getChat.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
    const view = render(<BubbleScreen />);
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    mockApi.getChat.mockResolvedValue(page([]));
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('It’s quiet in here.')).toBeTruthy();
    expect(mockRefresh).not.toHaveBeenCalled();
    view.unmount();
    mockApi.getChat.mockRejectedValue(new BubbleError('not_found', 'Bubble not found.'));
    render(<BubbleScreen />);
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  });
});

describe('posts and plans beside the chat', () => {
  beforeEach(() => {
    mockApi.listEvents.mockResolvedValue({ items: [], nextCursor: null });
  });

  it('opens straight on the page a link asks for, and marks plans seen', async () => {
    mockParams = { id: 'b-1', tab: 'plans' };
    render(<BubbleScreen />);
    expect(await screen.findByText(/Nothing is planned yet/)).toBeTruthy();
    expect(mockApi.getChat).not.toHaveBeenCalled();
    expect(mockApi.markBubbleSeen).toHaveBeenCalledWith('b-1');
  });
});

describe('make it yours', () => {
  it('saves the chosen look for everyone, and nothing before that', async () => {
    mockBubbles = [bubble('admin')];
    mockApi.setBubbleLook.mockResolvedValue(look);
    render(<Customise />);
    fireEvent.press(screen.getByRole('radio', { name: THEMES[3]!.label }));
    fireEvent.press(screen.getByRole('radio', { name: 'Soap film' }));
    fireEvent.press(screen.getByRole('radio', { name: 'Clear' }));
    fireEvent.press(screen.getByRole('radio', { name: 'Poster name' }));
    fireEvent(screen.getByLabelText('Film grain'), 'valueChange', false);
    expect(mockApi.setBubbleLook).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Save for everyone' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.setBubbleLook).toHaveBeenCalledWith({ bubbleId: 'b-1', theme: 'cherry', nameStyle: 'poster', grain: false, cover: null, photoId: null, backdrop: 'film' });
    expect(mockRefresh).toHaveBeenCalled();
  });

  it('uploads your own photo only when you save', async () => {
    mockBubbles = [bubble('admin')];
    global.fetch = jest.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) }) as never;
    jest.mocked(pickPhoto).mockResolvedValue({ files: [{ uri: 'file:///a.jpg', contentType: 'image/jpeg', byteSize: 4, durationMs: null, width: 10, height: 10 }], problems: [] });
    mockApi.beginUpload.mockResolvedValue({ mediaId: 'media-1', path: 'b-1/media-1' } as never);
    mockApi.setBubbleLook.mockResolvedValue(look);
    render(<Customise />);
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'Your photo' })));
    expect(mockApi.beginUpload).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Save for everyone' }));
    await waitFor(() => expect(mockApi.setBubbleLook).toHaveBeenCalledWith(expect.objectContaining({ cover: 'photo', photoId: 'media-1' })));
    expect(jest.mocked(media).finishUpload).toHaveBeenCalledWith('media-1');
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });
});
