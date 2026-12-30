import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type Bet, type Bubble, type ChatMessage, type Contact, type Merges, type Notification } from '@bubble/shared';

import Home from '@/app/(signed-in)/(tabs)/index';
import Bets from '@/app/(signed-in)/bets/[bubbleId]';
import CallIt from '@/app/(signed-in)/call-it/[bubbleId]';
import BubbleScreen from '@/app/(signed-in)/feed/[id]';
import Merge from '@/app/(signed-in)/merge/[bubbleId]';
import Merged from '@/app/(signed-in)/merged/[mergeId]';
import { awaitsYou, betLine, canSettle, closesWhen, sideLabel, sideNames, wallAt } from '@/bets/rules';
import { rowOrder } from '@/bubbles/rules';
import { downLine, startTonight } from '@/down/rules';
import { toDateString } from '@/events/rules';
import { api, media } from '@/lib/supabase';
import { historyOf } from '@/lore/rules';
import { afterEyebrow, afterLine, canBring, nightWords, popsLine } from '@/merges/rules';
import { describeNotification, pushDestination } from '@/notifications/rules';
import { cardFor } from '@/questions/rules';

jest.mock('@/lib/supabase', () => ({
  api: Object.fromEntries(
    ['callBet', 'pickSide', 'settleBet', 'listBets', 'getDown', 'setDown', 'listMerges', 'askMerge', 'withdrawMerge', 'answerMerge', 'joinMerge', 'getMerge', 'pickFromMerge', 'listContacts', 'getChat', 'markChatRead', 'markBubbleSeen', 'listBubbleActivity', 'listQuestions', 'listSundays', 'getHome', 'getFrontCards', 'notificationCount', 'listIntroductions', 'listUpcomingPlans'].map((name) => [name, jest.fn()]),
  ),
  media: { signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn(), pickPhoto: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const { ScrollView, View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { useState } = jest.requireActual<typeof import('react')>('react');
  const useSharedValue = (first: number) => useState(() => ({ get: () => first, set: () => undefined }))[0];
  return {
    __esModule: true, default: { ScrollView, View }, useSharedValue, useAnimatedReaction: jest.fn(), useAnimatedScrollHandler: jest.fn(),
    clamp: (n: number, low: number, high: number) => Math.min(Math.max(n, low), high), useAnimatedStyle: (style: () => object) => style(),
  };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn(), back: () => mockBack(), canGoBack: () => true, dismissTo: (...args: unknown[]) => mockDismissTo(...args) };
  return {
    useRouter: () => router,
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
    Redirect: () => null,
  };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  SafeAreaView: jest.requireActual<typeof import('react-native')>('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/live/LiveProvider', () => ({ useLive: () => undefined }));
let mockAccount: { displayName: string; bubbles: Bubble[]; invitations: never[] };
const mockRefresh = jest.fn();
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: mockAccount, refresh: mockRefresh }) }));

const mockApi = jest.mocked(api);
const ME = { userId: 'me', displayName: 'Ada' };
const ANA = { userId: 'ana', displayName: 'Ana' };
const DEV = { userId: 'dev', displayName: 'Dev' };
const LOOK = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null } as const;
const card = (id: string, name: string) => ({ id, name, look: LOOK });
const bubble = (overrides: Partial<Bubble> = {}): Bubble => ({
  id: 'b-1', name: 'Supper', description: '', vibe: 'chill', look: LOOK, merge: null, role: 'admin', invitations: [], inviteReplies: [], referrals: [],
  members: [{ ...ME, role: 'admin' }, { ...ANA, role: 'member' }, { ...DEV, role: 'member' }], ...overrides,
});
const TOMORROW = toDateString(new Date(Date.now() + 86_400_000));
const merged = bubble({ id: 'm-1', name: 'Supper × Gym', merge: { night: TOMORROW, popsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), from: ['Supper', 'Gym'], other: null } });
const bet = (overrides: Partial<Bet> = {}): Bet => ({ stake: 'Loser brings dessert', closesAt: new Date(Date.now() + 3_600_000).toISOString(), mine: null, yes: [DEV], no: [], said: null, disputed: false, result: null, settledAt: null, ...overrides });
const message = (over: Partial<Bet> | null = {}, overrides: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'c-1', bubbleId: 'b-1', seq: 1, senderId: 'dev', senderName: 'Dev', body: 'Ana will be late', createdAt: '2030-01-01T00:00:00Z', replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: over && bet(over), update: null, plan: null, attachments: [], ...overrides });
const merges = (overrides: Partial<Merges> = {}): Merges => ({ asks: [], offers: [], popped: [], sent: [], ...overrides });
const chat = (...messages: ChatMessage[]) => mockApi.getChat.mockResolvedValue({ messages, nextBefore: null, newestSeq: 1, readSeq: 1, unread: 0 });

const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
const pickLabel = (label: string): typeof ActionSheetIOS.showActionSheetWithOptions => (options, callback) => callback(options.options.indexOf(label));
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => {
  const target = await button(name);
  await act(async () => fireEvent.press(target));
};
const choose = async (name: string | RegExp, label: string) => {
  sheet.mockImplementationOnce(pickLabel(label));
  await press(name);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.getFrontCards.mockResolvedValue({ latest: [], memories: [] });
  sheet.mockImplementation(() => undefined);
  mockParams = { id: 'b-1', bubbleId: 'b-1' };
  mockAccount = { displayName: 'Ada', bubbles: [bubble()], invitations: [] };
  mockRefresh.mockResolvedValue(undefined);
  jest.mocked(media.signedUrls).mockResolvedValue({} as never);
  chat(message());
  mockApi.markBubbleSeen.mockResolvedValue(undefined as never);
  mockApi.listBubbleActivity.mockResolvedValue([]);
  mockApi.listQuestions.mockResolvedValue([]);
  mockApi.listSundays.mockResolvedValue([]);
  mockApi.getHome.mockResolvedValue({ actions: [], actionCount: 0, unreadMessages: 0, pins: [], recent: [], events: [] });
  mockApi.notificationCount.mockResolvedValue(0);
  mockApi.listIntroductions.mockResolvedValue([]);
  mockApi.listUpcomingPlans.mockResolvedValue({ items: [], total: 0, nextCursor: null });
  mockApi.listMerges.mockResolvedValue(merges());
  mockApi.getDown.mockResolvedValue({ on: false, until: '2030-01-02T05:00:00Z', people: [] });
});

describe('rules', () => {
  const now = new Date(2030, 0, 2, 12).getTime(); // a Wednesday
  const at = (day: number, hour: number, minute = 0) => new Date(2030, 0, day, hour, minute).toISOString();

  it('gives the side with more people more room, up to a point', () => {
    expect(wallAt({ yes: [DEV], no: [ME] })).toBe(0.5);
    expect(wallAt({ yes: [DEV, ME], no: [] })).toBeCloseTo(0.62);
    expect(wallAt({ yes: [], no: Array.from({ length: 20 }, () => DEV) })).toBeCloseTo(0.33);
    expect(sideNames([], 'me')).toBe('Nobody yet');
    expect(sideNames([DEV, ANA, ME], 'me')).toBe('You, Dev +1');
  });

  it('says where a bet stands', () => {
    const line = (over: Partial<Bet>) => betLine(bet({ closesAt: at(2, 21), ...over }), 'me', now);
    expect(line({})).toBe('Pick a side by 9 PM');
    expect(closesWhen(at(4, 9, 30), now)).toBe('Friday at 9:30 AM');
    expect(line({ closesAt: at(2, 11) })).toBe('Sides are locked.');
    expect(line({ said: { result: 'yes', by: DEV, side: 'yes' } })).toBe('Dev says it happened.');
    expect(line({ said: { result: 'off', by: ME, side: 'no' } })).toBe('You said it’s off. That stands tomorrow if nobody objects.');
    expect(line({ disputed: true })).toMatch(/one side gives in/);
    expect(line({ result: 'yes', no: [ANA, ME] })).toBe('It happened. You and Ana lost.');
    expect(line({ result: 'no' })).toBe('It didn’t happen. Dev lost.');
    expect(line({ result: 'yes' })).toBe('It happened.');
    expect(line({ result: 'off' })).toBe('Called off.');
    expect(sideLabel('no', [], 'me')).toBe('No, nobody yet');
  });

  it('knows whose word it is waiting for', () => {
    const said = { result: 'yes', by: DEV, side: 'yes' } as const;
    expect([awaitsYou(bet({ said, mine: 'no' })), awaitsYou(bet({ said, mine: 'yes' })), awaitsYou(bet({ said }))]).toEqual([true, false, false]);
    expect([canSettle(bet()), canSettle(bet({ mine: 'yes' })), canSettle(bet({ mine: 'yes', result: 'yes' }))]).toEqual([false, true, false]);
  });

  it('says who else is down, and starts tonight at a sensible hour', () => {
    const down = (people: typeof ME[], on = true) => ({ on, until: '', people });
    expect([downLine(null), downLine(down([], false))]).toEqual([null, null]);
    expect(downLine(down([]))).toMatch(/^You’re down tonight/);
    expect(downLine(down([ANA]))).toBe('Ana is down tonight too');
    expect(downLine(down([ANA, DEV]))).toBe('Ana and Dev are down tonight too');
    expect(downLine(down([ANA, DEV, ME, { userId: 'z', displayName: 'Zoe' }]))).toBe('Ana, Dev and 2 more are down tonight too');
    expect(startTonight(new Date(2030, 0, 2, 12))).toEqual({ date: '2030-01-02', time: '19:00' });
    expect(startTonight(new Date(2030, 0, 2, 20, 30))).toEqual({ date: '2030-01-02', time: '21:00' });
    expect(startTonight(new Date(2030, 0, 2, 23, 30))).toEqual({ date: '2030-01-03', time: '00:00' });
    expect(startTonight(new Date(2030, 0, 3, 1))).toEqual({ date: '2030-01-03', time: '02:00' });
  });

  it('puts a merge that is about to happen first on Home', () => {
    const later = bubble({ id: 'm-2', name: 'Later', merge: { ...merged.merge!, popsAt: new Date(Date.now() + 9 * 86_400_000).toISOString() } });
    const row = rowOrder([bubble(), later, { ...merged, merge: { ...merged.merge!, popsAt: new Date(Date.now() + 86_400_000).toISOString() } }], ['b-1'], new Map(), Date.now());
    expect(row.map((b) => b.id)).toEqual(['m-1', 'b-1', 'm-2']);
  });

  it('talks about a merge’s night the way people do', () => {
    expect(['2030-01-02', '2030-01-03', '2030-01-05', '2030-01-12'].map((d) => nightWords(d, now))).toEqual(['tonight', 'tomorrow night', 'Saturday night', 'on Sat, Jan 12']);
    expect(popsLine({ night: '2030-01-02', popsAt: at(3, 12), from: ['a', 'b'], other: null }, now)).toBe('One night only. Pops tomorrow at noon.');
    expect(popsLine({ night: '2030-01-05', popsAt: at(6, 7, 30), from: ['a', 'b'], other: null }, now)).toBe('One night only. Pops Sunday at 7:30 AM.');
    expect([afterEyebrow('2030-01-01', now), afterEyebrow('2029-12-30', now)]).toEqual(['Last night', 'Sun, Dec 30']);
    expect(afterLine({ people: [{}, {}] as never, photos: [{}] as never })).toMatch(/^3 people, 1 photo\. /);
    expect(canBring([bubble(), bubble({ id: 'b-2' }), bubble({ id: 'b-3', role: 'member' }), merged], 'b-1').map((b) => b.id)).toEqual(['b-2']);
  });

  it('gives last night’s merge Home’s card, behind a plan that needs you, and keeps it in the history', () => {
    const popped = { id: 'm-1', night: '2030-01-01', bubble: card('m-1', 'Supper × Gym') };
    const plan = { startsAt: at(9, 12), myResponse: null } as never;
    expect(cardFor(plan, undefined, undefined, now, popped)).toBe('plan');
    expect(cardFor(undefined, {} as never, {} as never, now, popped)).toBe('popped');
    const past = { id: 'm-1', night: '2030-01-01', poppedAt: at(2, 12), with: 'Gym', people: 9 };
    expect(historyOf([], [], true, [past]).map((row) => row.kind)).toEqual(['merge']);
    expect(historyOf([{ id: 'l', createdAt: at(3, 1) } as never], [], false, [past])).toHaveLength(1);
  });

  it('leads from each alert to the right place', () => {
    const base = { id: 'n', createdAt: '', readAt: null, detail: 'Gym', postId: null, replyId: null, threadId: null, invitationId: null, actor: ANA, bubble: { id: 'b-1', name: 'Supper' }, event: null };
    const say = (kind: Notification['kind']) => describeNotification({ ...base, kind } as Notification);
    expect(say('bet_said')).toMatchObject({ title: 'Ana says how your bet ended', href: { pathname: '/bets/[bubbleId]' } });
    expect(say('bet_settled')).toMatchObject({ detail: 'Supper', href: { pathname: '/bets/[bubbleId]' } });
    expect(say('down')).toMatchObject({ title: 'Ana is down tonight too', href: { pathname: '/front/[id]' } });
    expect(say('merge_ask')).toMatchObject({ detail: 'Gym', href: '/' });
    expect(say('merge_yes')).toMatchObject({ title: 'Ana said yes to merging', href: { pathname: '/front/[id]' } });
    expect(say('merge_on')).toMatchObject({ title: 'Supper is merging with Gym', href: '/' });
    expect(say('merge_popped')).toMatchObject({ title: 'Supper popped', href: { pathname: '/merged/[mergeId]', params: { mergeId: 'b-1' } } });
    const night = { ...base, kind: 'album', event: { id: 'e-1', title: 'Karaoke', startsAt: null, timeZone: 'UTC' } } as Notification;
    expect(describeNotification(night)).toMatchObject({ title: 'Got photos from Karaoke?', href: { pathname: '/album/[eventId]', params: { eventId: 'e-1' } } });
    expect(pushDestination({ kind: 'album', eventId: 'e-1' })).toEqual({ pathname: '/album/[eventId]', params: { eventId: 'e-1' } });
    expect(pushDestination({ kind: 'merge_popped', bubbleId: 'b-1' })).toEqual({ pathname: '/merged/[mergeId]', params: { mergeId: 'b-1' } });
    expect(pushDestination({ kind: 'down', bubbleId: 'b-1' })).toEqual({ pathname: '/front/[id]', params: { id: 'b-1' } });
    expect(pushDestination({ kind: 'bet_said' })).toBe('/notifications');
    expect(pushDestination({ kind: 'merge_on' })).toBe('/');
  });
});

describe('the plus in a bubble', () => {
  it('keeps everything in one list, with merging for hosts only', async () => {
    const view = render(<BubbleScreen />);
    await press('Add');
    for (const name of ['Photo or video', /^Plan something/, 'Add to the List', /^Call it/, /^Down tonight/, 'Introduce two people', /^Merge with a bubble/]) expect(await button(name)).toBeTruthy();
    await press(/^Call it/);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/call-it/[bubbleId]', params: { bubbleId: 'b-1' } });
    expect(screen.queryByRole('button', { name: 'Photo or video' })).toBeNull();
    view.unmount();
    mockAccount = { ...mockAccount, bubbles: [bubble({ role: 'member' })] };
    render(<BubbleScreen />);
    await press('Add');
    expect(screen.queryByRole('button', { name: /^Merge/ })).toBeNull();
  });

  it('leaves out what lasts in a merge, which has a chat and a plan', async () => {
    mockAccount = { ...mockAccount, bubbles: [merged] };
    mockParams = { id: 'm-1', tab: 'lore' };
    render(<BubbleScreen />);
    expect(await screen.findByText(/^One night only/)).toBeTruthy();
    await press('Add');
    expect(screen.queryByRole('button', { name: /^(Down|Merge|Add to)/ })).toBeNull();
    await press(/^Plan something/);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/new-event', params: { bubbleId: 'm-1', date: TOMORROW } });
  });
});

describe('bets', () => {
  it('takes your side right in the chat', async () => {
    mockApi.pickSide.mockResolvedValueOnce(message({ mine: 'no', no: [ME] })).mockResolvedValueOnce(message());
    render(<BubbleScreen />);
    await press('No, nobody yet');
    expect(mockApi.pickSide).toHaveBeenLastCalledWith('c-1', 'no');
    await press('No, You');
    expect(mockApi.pickSide).toHaveBeenLastCalledWith('c-1', null);
    expect(await button('No, nobody yet')).toBeTruthy();
  });

  it('asks how it ended, and says when that fails', async () => {
    chat(message({ mine: 'yes', yes: [ME], no: [ANA] }, { senderId: 'me' }));
    mockApi.settleBet.mockRejectedValueOnce(new BubbleError('invalid_input', 'This bet is settled.'));
    render(<BubbleScreen />);
    // Whoever called it can't switch.
    expect((await button('No, Ana')).props.accessibilityState).toMatchObject({ disabled: true });
    await choose(/^Say how it ended/, 'It happened');
    expect(mockApi.settleBet).toHaveBeenCalledWith('c-1', 'yes');
    expect(await screen.findByRole('alert')).toHaveTextContent('This bet is settled.');
    expect(mockApi.getChat).toHaveBeenCalledTimes(2);
  });

  it('lets the other side agree or object', async () => {
    const waiting = message({ mine: 'no', no: [ME], said: { result: 'yes', by: DEV, side: 'yes' } });
    mockApi.listBets.mockResolvedValue({ open: [waiting], settled: [message({ result: 'no' }, { id: 'c-2', body: 'It rains' })] });
    mockApi.settleBet.mockResolvedValueOnce(message({ mine: 'no', no: [ME], disputed: true }));
    render(<Bets />);
    expect(await screen.findByText('It didn’t happen. Dev lost.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Agree: Dev says it happened.' })).toBeTruthy();
    await press('Disagree: Dev says it happened.');
    expect(mockApi.settleBet).toHaveBeenCalledWith('c-1', 'no');
  });

  it('calls one and goes back to the bubble', async () => {
    mockApi.callBet.mockResolvedValue(message());
    render(<CallIt />);
    expect((await button('Call it')).props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(screen.getByLabelText('What’s going to happen?'), 'Dev will\nbe late');
    fireEvent.changeText(screen.getByLabelText('What does the loser do?'), 'Dishes');
    fireEvent.press(screen.getByRole('radio', { name: 'A week' }));
    await press('Call it');
    expect(mockApi.callBet).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', claim: 'Dev will be late', stake: 'Dishes', hours: 168 }));
    expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: 'b-1' } });
  });
});

describe('Down tonight?', () => {
  it('stays quiet until it is mutual, then offers a plan', async () => {
    mockApi.setDown.mockResolvedValueOnce({ on: true, until: '', people: [] });
    const view = render(<BubbleScreen />);
    await press('Add');
    await press(/^Down tonight/);
    expect(mockApi.setDown).toHaveBeenCalledWith('b-1', true, expect.any(String));
    expect(await screen.findByText(/^You’re down tonight/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make a plan' })).toBeNull();
    view.unmount();

    mockApi.getDown.mockResolvedValue({ on: true, until: '', people: [ANA] });
    render(<BubbleScreen />);
    await press('Make a plan');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/new-event', params: { bubbleId: 'b-1', tonight: '1' } });
    mockApi.setDown.mockResolvedValueOnce({ on: false, until: '', people: [] });
    await choose(/^Ana is down tonight too/, 'I’m not down anymore');
    expect(mockApi.setDown).toHaveBeenLastCalledWith('b-1', false, expect.any(String));
    await waitFor(() => expect(screen.queryByText('Ana is down tonight too')).toBeNull());
  });

  it('says so when it didn’t work', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockApi.setDown.mockRejectedValueOnce(new Error('offline'));
    render(<BubbleScreen />);
    await press('Add');
    await press(/^Down tonight/);
    expect(alert).toHaveBeenCalled();
  });
});

describe('Merge', () => {
  const contact = { ...ANA, bubbles: ['Supper'], blockedByMe: false } as Contact;

  it('asks a friend for a night, and can take it back', async () => {
    mockApi.listContacts.mockResolvedValue([contact]);
    mockApi.listMerges.mockResolvedValue(merges({ sent: [{ id: 'a-1', bubbleId: 'b-1', to: DEV, night: TOMORROW, declined: false }, { id: 'a-2', bubbleId: 'b-1', to: ANA, night: TOMORROW, declined: true }, { id: 'a-3', bubbleId: 'b-9', to: ANA, night: TOMORROW, declined: false }] }));
    mockApi.askMerge.mockResolvedValue({ id: 'a-4' });
    mockApi.withdrawMerge.mockResolvedValue(undefined as never);
    render(<Merge />);
    expect(await screen.findByText('Waiting for Dev, for tomorrow night.')).toBeTruthy();
    expect(screen.getByText('Ana can’t make it tomorrow night.')).toBeTruthy();
    await press('Take back asking Dev');
    expect(mockApi.withdrawMerge).toHaveBeenCalledWith('a-1');
    await press('Ask Ana');
    fireEvent.changeText(screen.getByLabelText('Say why (optional)'), 'You lift, we eat');
    await press('Ask Ana');
    expect(mockApi.askMerge).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', userId: 'ana', night: TOMORROW, words: 'You lift, we eat' }));
    expect(await screen.findByText('Now it’s up to Ana')).toBeTruthy();
  });

  it('is answered on Home by picking a bubble to bring', async () => {
    mockAccount = { ...mockAccount, bubbles: [bubble(), merged] };
    mockApi.listMerges.mockResolvedValue(merges({ asks: [{ id: 'a-1', by: ANA, bubble: card('b-9', 'Gym'), night: TOMORROW, words: 'You lift, we eat' }] }));
    mockApi.answerMerge.mockResolvedValue({ bubbleId: 'm-9' });
    render(<Home />);
    expect(await screen.findByText('Ana wants to merge tomorrow night')).toBeTruthy();
    await choose('Pick a bubble to merge with Gym', 'Supper');
    expect(sheet.mock.calls[0]![0].options).toEqual(['Supper', 'Cancel']);
    expect(mockApi.answerMerge).toHaveBeenCalledWith('a-1', 'b-1');
    expect(mockRefresh).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/feed/[id]', params: { id: 'm-9' } });
    mockApi.answerMerge.mockResolvedValue(null);
    await press('Don’t merge with Gym');
    expect(mockApi.answerMerge).toHaveBeenLastCalledWith('a-1', null);
  });

  it('lets each member decide, and leads back to it the morning after', async () => {
    mockApi.listMerges.mockResolvedValue(merges({ offers: [{ id: 'm-1', night: TOMORROW, mine: card('b-1', 'Supper'), theirs: card('b-9', 'Gym'), going: 2 }], popped: [{ id: 'm-0', night: '2030-01-01', bubble: card('m-0', 'Supper × Climbing') }] }));
    mockApi.joinMerge.mockRejectedValueOnce(new BubbleError('not_found', 'That merge is no longer available.')).mockResolvedValue(undefined as never);
    render(<Home />);
    await press('Join the merge with Gym');
    expect(await screen.findByText('That merge is no longer available.')).toBeTruthy();
    await press('Skip the merge with Gym');
    expect(mockApi.joinMerge).toHaveBeenLastCalledWith('m-1', false);
    await press('See the photos and people');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/merged/[mergeId]', params: { mergeId: 'm-0' } });
  });

  it('keeps a pick private until it is mutual', async () => {
    mockParams = { mergeId: 'm-0' };
    const person = (who: typeof ME, over = {}) => ({ ...who, from: 'Gym', connected: false, picked: false, ...over });
    mockApi.getMerge.mockResolvedValue({ id: 'm-0', night: '2030-01-01', bubble: card('m-0', 'Supper × Gym'), from: ['Supper', 'Gym'], choosing: true, people: [person(ANA), person(DEV, { connected: true, from: 'Supper' }), person({ userId: 'zoe', displayName: 'Zoe' })], photos: [] });
    mockApi.pickFromMerge.mockResolvedValueOnce({ connected: false }).mockResolvedValueOnce({ connected: true });
    render(<Merged />);
    expect(await screen.findByText('With Dev, who you already know.')).toBeTruthy();
    await press('Pick Ana');
    expect(await button('Take back picking Ana')).toBeTruthy();
    await press('Pick Zoe');
    await press('Say hello to Zoe');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/messages/[userId]', params: { userId: 'zoe' } });
  });
});
