import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import type { Bubble, ChatMessage, EventSummary, PersonPage } from '@bubble/shared';

import Bring from '@/app/(signed-in)/bring/[bubbleId]';
import Person from '@/app/(signed-in)/person/[userId]';
import Thread from '@/app/(signed-in)/thread/[messageId]';
import { hostNotes } from '@/bubbles/host';
import { api } from '@/lib/supabase';
import { birthdayLine, hostLine, togetherLine } from '@/people/rules';

jest.mock('@/lib/supabase', () => ({
  api: {
    getThread: jest.fn(), sendChat: jest.fn(), setChatReaction: jest.fn(), deleteChatMessage: jest.fn(),
    listSuggestions: jest.fn(), suggestFriend: jest.fn(), friendLink: jest.fn(), getPerson: jest.fn(), mediaUrls: jest.fn(async () => []),
  },
}));
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  Redirect: () => null,
  Stack: { Screen: () => null },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));
jest.mock('@/live/LiveProvider', () => ({ useLive: () => undefined }));
let mockBubbles: Bubble[] = [];
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: mockBubbles }, refresh: jest.fn() }) }));

const mockApi = jest.mocked(api);
const look = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null } as const;
const bubble = (role: 'admin' | 'member' = 'member'): Bubble => ({
  id: 'b-1', name: 'Supper', description: '', vibe: 'chill', look, role, invitations: [], inviteReplies: [], referrals: [], merge: null,
  members: [{ userId: 'u-me', displayName: 'Ada', role }, { userId: 'u-mary', displayName: 'Mary', role: 'member' }],
});
const message = (seq: number, overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m-${seq}`, bubbleId: 'b-1', seq, senderId: 'u-mary', senderName: 'Mary', body: `line ${seq}`, createdAt: new Date(2030, 0, 1, 12, seq).toISOString(),
  replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, update: null, plan: null, attachments: [], ...overrides,
});
const person = (overrides: Partial<PersonPage> = {}): PersonPage => ({
  userId: 'u-mary', displayName: 'Mary', mine: false, nights: 2, last: null, hosted: 0, thanks: 0, introduced: 0, introducedBy: null, titles: [], photos: [], said: [], finds: [], bubbles: [], birthday: null, broughtBy: [], ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockBubbles = [bubble()];
});

describe('a thread', () => {
  beforeEach(() => {
    mockParams = { messageId: 'm-1', bubbleId: 'b-1' };
  });

  it('shows the message and its replies without quoting it again, and answers it', async () => {
    const quote = { id: 'm-1', senderName: 'Mary', excerpt: 'line 1' };
    mockApi.getThread.mockResolvedValue({ rootId: 'm-1', bubbleId: 'b-1', messages: [message(1), message(2, { threadId: 'm-1', replyTo: quote })] });
    mockApi.sendChat.mockResolvedValue(message(3, { senderId: 'u-me', senderName: 'Ada', body: 'Count me in', threadId: 'm-1', replyTo: quote }));
    render(<Thread />);
    expect(await screen.findByText('1 reply')).toBeTruthy();
    expect(screen.getAllByText('line 1')).toHaveLength(1);
    fireEvent.changeText(screen.getByLabelText('Message the thread'), 'Count me in');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Send' })));
    expect(mockApi.sendChat).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', body: 'Count me in', replyToId: 'm-1' }));
    expect(screen.getByText('2 replies')).toBeTruthy();
  });

  it('goes back to the chat once nothing is left in it', async () => {
    mockApi.getThread.mockResolvedValue({ rootId: 'm-1', bubbleId: 'b-1', messages: [] });
    render(<Thread />);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/feed/[id]', params: { id: 'b-1' } }));
  });
});

describe('bringing a friend in', () => {
  beforeEach(() => {
    mockParams = { bubbleId: 'b-1' };
  });

  it('asks the hosts with a name and a reason', async () => {
    mockApi.listSuggestions.mockResolvedValue([]);
    mockApi.suggestFriend.mockResolvedValue([{ id: 's-1', name: 'Sam', why: 'Funny', status: 'pending', canSend: false }]);
    render(<Bring />);
    await waitFor(() => expect(mockApi.listSuggestions).toHaveBeenCalled());
    fireEvent.press(screen.getByRole('button', { name: 'Ask the hosts' }));
    expect(await screen.findByText('Use 1–60 characters for their name.')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Who'), 'Sam');
    fireEvent.changeText(screen.getByLabelText('Why they’d fit'), 'Funny');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Ask the hosts' })));
    expect(mockApi.suggestFriend).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', name: 'Sam', why: 'Funny' }));
    expect(screen.getByText('Waiting for a host')).toBeTruthy();
  });

  it('gives whoever suggested them the link once a host says yes', async () => {
    mockApi.listSuggestions.mockResolvedValue([{ id: 's-1', name: 'Sam', why: '', status: 'approved', canSend: true }]);
    mockApi.friendLink.mockResolvedValue({ token: 'tok' } as never);
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    render(<Bring />);
    const send = await screen.findByRole('button', { name: 'Send Sam the link' });
    await act(async () => fireEvent.press(send));
    expect(mockApi.friendLink).toHaveBeenCalledWith('s-1');
    expect(share.mock.calls[0]![0]).toEqual({ message: expect.stringContaining('tok') });
  });
});

describe('a person', () => {
  it('says who they came with and when their birthday is', async () => {
    mockParams = { userId: 'u-mary' };
    mockApi.getPerson.mockResolvedValue(person({ birthday: { month: 2, day: 29 }, broughtBy: [{ bubbleId: 'b-1', name: 'Dev' }], bubbles: ['b-1'] }));
    render(<Person />);
    expect(await screen.findByText('Birthday February 29')).toBeTruthy();
    expect(screen.getByText('with Dev')).toBeTruthy();
  });

  it('puts what you have done together in words', () => {
    expect(togetherLine(person())).toBe('Two nights together.');
    expect(togetherLine(person({ nights: 0, introducedBy: { userId: 'd', displayName: 'Dev' } }))).toBe('Dev introduced you. No nights together yet.');
    expect(togetherLine(person({ mine: true, nights: 3, introduced: 1 }))).toBe('Three nights out with your people. One introduction of yours worked out.');
    expect(hostLine({ hosted: 0, thanks: 0 })).toBeNull();
    expect(hostLine({ hosted: 4, thanks: 2 })).toBe('Hosted four nights, thanked twice.');
    expect(birthdayLine({ month: 12, day: 1 })).toBe('December 1');
  });
});

describe('what a host could do', () => {
  const event = (overrides: Partial<EventSummary>): EventSummary =>
    ({ id: 'e-1', title: 'Dinner', startsAt: '2030-01-01T02:00:00Z', localDate: '2030-01-01', localTime: '18:00', timeZone: 'UTC', counts: { yes: 1, maybe: 0, no: 0 }, ...overrides }) as EventSummary;

  it('asks for a date first, then for answers, and only then for a plan', () => {
    const group = bubble('admin');
    expect(hostNotes(group, [event({ id: 'e-2', title: 'Soup' })], [event({})]).map((n) => n.title)).toEqual(['Soup needs a date', '1 person hasn’t answered']);
    expect(hostNotes(group, [], [event({ counts: { yes: 1, maybe: 0, no: 1 } })])).toEqual([]);
    expect(hostNotes(group, [], []).map((n) => n.to)).toEqual(['plan']);
  });
});
