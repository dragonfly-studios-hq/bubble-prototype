import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type Bubble, type ChatMessage, type Lore, type Notification, type Season, type SettledTitle, type Sunday, type Title, type TitlesPage } from '@bubble/shared';

import Home from '@/app/(signed-in)/(tabs)/index';
import BubbleScreen from '@/app/(signed-in)/feed/[id]';
import Keep from '@/app/(signed-in)/keep/[bubbleId]';
import SeasonPage from '@/app/(signed-in)/season/[bubbleId]';
import SundayResults from '@/app/(signed-in)/sunday/[bubbleId]';
import Titles from '@/app/(signed-in)/titles/[bubbleId]';
import { asTab } from '@/bubbles/rules';
import { PeopleStrip } from '@/bubbles/PeopleStrip';
import { api, media } from '@/lib/supabase';
import { historyOf, keptBy, quoted } from '@/lore/rules';
import { describeNotification, pushDestination } from '@/notifications/rules';
import { cardFor } from '@/questions/rules';
import { becauseLine, inWords, metLine, moveLine, movesFor, nextLine, raceLine, sundayHeadline, titlesByPerson, togetherLine } from '@/titles/rules';

jest.mock('@/lib/supabase', () => ({
  api: Object.fromEntries(
    ['getTitles', 'setTitle', 'passTitle', 'listSundays', 'getSunday', 'listSeasons', 'listPastMerges', 'listAlbums', 'listLore', 'keepAsLore', 'writeLore', 'removeLore', 'getChat', 'markChatRead', 'markBubbleSeen', 'listFeed', 'listBubbleActivity', 'listQuestions', 'getHome', 'notificationCount', 'listIntroductions', 'listUpcomingPlans', 'setChatReaction'].map((name) => [name, jest.fn()]),
  ),
  media: { signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn(), pickPhoto: jest.fn() }));
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: (...args: unknown[]) => mockPush(...args), replace: (...args: unknown[]) => mockReplace(...args), back: () => mockBack(), canGoBack: () => true };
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
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: mockAccount, refresh: jest.fn() }) }));

const mockApi = jest.mocked(api);
const ME = { userId: 'me', displayName: 'Ada' };
const ANA = { userId: 'ana', displayName: 'Ana' };
const DEV = { userId: 'dev', displayName: 'Dev' };
const bubble = (role: 'admin' | 'member' = 'member'): Bubble => ({
  id: 'b-1', name: 'Supper', description: '', look: { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null }, role, invitations: [], inviteReplies: [], referrals: [], merge: null,
  members: [{ ...ME, role }, { ...ANA, role: 'member' }, { ...DEV, role: 'member' }],
});
const title = (overrides: Partial<Title> = {}): Title => ({ key: 'host', name: null, active: true, needs: 1, holder: ANA, passed: false, standings: [{ ...ANA, count: 3 }, { ...DEV, count: 1 }], ...overrides });
const titlesPage = (titles: Title[], overrides: Partial<TitlesPage> = {}): TitlesPage => ({ season: { number: 1, week: 3, marks: [true, false, null, null, null, null, null, null] }, nextAt: '2030-03-03T19:00:00Z', last: 2, titles, ...overrides });
const settled = (overrides: Partial<SettledTitle> = {}): SettledTitle => ({ key: 'host', name: null, holder: DEV, count: 3, from: ANA, moved: true, ...overrides });
const sunday = (overrides: Partial<Sunday> = {}): Sunday => ({
  bubbleId: 'b-1', week: 2, at: '2030-03-03T19:00:00Z', season: 1, number: 2, gatherings: 2, marks: [true, true, null, null, null, null, null, null],
  titles: [settled(), settled({ key: 'taste', holder: ME, from: DEV, count: 4 }), settled({ key: 'late', holder: ANA, from: null, moved: false, count: 2 })], seen: false, ...overrides,
});
const season = (overrides: Partial<Season> = {}): Season => ({ number: 1, from: '2030-01-01T19:00:00Z', to: '2030-02-26T19:00:00Z', marks: [true, true, false, true, true, true, false, true], gatherings: 9, photos: 212, titles: [settled({ from: null }), settled({ key: 'late', holder: ME, from: null })], ...overrides });
const lore = (id: string, overrides: Partial<Lore> = {}): Lore => ({ id, bubbleId: 'b-1', text: 'I’ll be there in five.', context: 'Arrived 94 minutes later', saidBy: DEV, addedBy: ANA, saidAt: '2030-03-01T12:00:00Z', createdAt: '2030-03-02T12:00:00Z', canRemove: true, attachments: [], ...overrides });
const message = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'm-1', bubbleId: 'b-1', seq: 1, senderId: 'dev', senderName: 'Dev', body: 'Soup is a drink', createdAt: '2030-01-01T00:00:00Z', replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, attachments: [], ...overrides });

const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
const pickLabel = (label: string): typeof ActionSheetIOS.showActionSheetWithOptions => (options, callback) => callback(options.options.indexOf(label));
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => {
  const target = await button(name);
  await act(async () => fireEvent.press(target));
};
const choose = async (row: RegExp, label: string) => {
  sheet.mockImplementationOnce(pickLabel(label));
  await press(row);
};

beforeEach(() => {
  jest.clearAllMocks();
  sheet.mockImplementation(() => undefined);
  mockParams = { bubbleId: 'b-1' };
  mockAccount = { displayName: 'Ada', bubbles: [bubble()], invitations: [] };
  mockApi.getTitles.mockResolvedValue(titlesPage([title()]));
  mockApi.listSundays.mockResolvedValue([]);
  jest.mocked(media.signedUrls).mockResolvedValue({} as never);
  mockApi.listSeasons.mockResolvedValue([]);
  mockApi.listPastMerges.mockResolvedValue([]);
  mockApi.listAlbums.mockResolvedValue([]);
  mockApi.listLore.mockResolvedValue({ items: [], nextCursor: null });
  mockApi.getChat.mockResolvedValue({ messages: [message()], nextBefore: null, newestSeq: 1, readSeq: 1, unread: 0 });
  mockApi.listFeed.mockResolvedValue({ items: [], nextCursor: null });
  mockApi.markBubbleSeen.mockResolvedValue(undefined as never);
  mockApi.listBubbleActivity.mockResolvedValue([]);
  mockApi.listQuestions.mockResolvedValue([]);
  mockApi.getHome.mockResolvedValue({ actions: [], actionCount: 0, unreadMessages: 0, pins: [], recent: [], events: [] });
  mockApi.notificationCount.mockResolvedValue(0);
  mockApi.listIntroductions.mockResolvedValue([]);
  mockApi.listUpcomingPlans.mockResolvedValue({ items: [], total: 0, nextCursor: null });
});

describe('titles rules', () => {
  const race = (counts: [typeof ME, number][], holder: typeof ME | null, needs = 1) => raceLine(title({ holder, needs, standings: counts.map(([p, count]) => ({ ...p, count })) }), 'me');

  it('says how close it is, to whoever is looking', () => {
    expect(race([[ANA, 3]], ANA)).toBe('Unchallenged.');
    expect(race([[ANA, 5], [DEV, 2]], ANA)).toBe('Dev has 2.');
    expect(race([[ANA, 5], [ME, 2]], ANA)).toBe('You have 2.');
    expect(race([[ANA, 3], [DEV, 2]], ANA)).toBe('Dev is one behind.');
    expect(race([[ANA, 3], [ME, 2]], ANA)).toBe('You’re one behind.');
    expect(race([[ANA, 3], [ME, 3]], ANA)).toBe('You’ve caught up. One more takes it.');
    expect(race([[ME, 3], [DEV, 3]], ME)).toBe('Dev has caught up.');
    expect(race([[ME, 4], [ANA, 3]], ANA)).toBe('You’re ahead. Hold on until Sunday.');
    expect(race([[DEV, 4], [ME, 3]], ME)).toBe('Dev is ahead. You have until Sunday.');
    expect(race([[DEV, 4], [ANA, 3]], ANA)).toBe('Dev is ahead.');
  });

  it('says how to win one nobody has', () => {
    expect(race([], null)).toBe('Host a night people come to');
    expect(race([[ME, 1]], null, 2)).toBe('Host a night people come to. You have 1 of 2.');
    expect(race([[DEV, 2]], null, 2)).toBe('Dev gets it on Sunday, if it stays like this.');
    expect(race([[ME, 2]], null, 2)).toBe('Yours on Sunday, if it stays like this.');
  });

  it('puts what is about you first on Sunday', () => {
    expect(movesFor(sunday().titles, 'me').map((t) => t.key)).toEqual(['taste', 'host']);
    expect(movesFor(sunday().titles, 'ana').map((t) => t.key)).toEqual(['host', 'taste']);
    expect(sundayHeadline(sunday(), 'me')).toBe('You took Taste Maker from Dev');
    expect(sundayHeadline(sunday(), 'ana')).toBe('Dev took Best Host from you');
    expect(moveLine(settled({ name: 'The Boss' }), 'me')).toBe('Dev is The Boss');
    expect(moveLine(settled({ holder: ME, from: null }), 'me')).toBe('You’re Best Host');
    expect(becauseLine(settled(), 'me')).toBe('3 nights hosted. Ana has been told.');
    expect(becauseLine(settled(), 'ana')).toBe('3 nights hosted.');
    expect(sundayHeadline(sunday({ titles: [settled({ moved: false })] }), 'me')).toBe('Nobody lost a title');
    expect(sundayHeadline(sunday({ titles: [], number: 8 }), 'me')).toBe('Season one is over');
    expect(sundayHeadline(sunday({ titles: [] }), 'me')).toBe('You got together');
  });

  it('reads like a person wrote it', () => {
    expect([0, 1, 2, 3].map(togetherLine)).toEqual(['A quiet week.', 'You got together once this week.', 'You got together twice this week.', 'You got together three times this week.']);
    expect(metLine(season().marks)).toBe('You got together in 6 of 8 weeks');
    expect([inWords(8), inWords(14)]).toEqual(['eight', '14']);
    const at = new Date(2030, 2, 3, 19).toISOString();
    expect(nextLine(at, new Date(2030, 1, 27).getTime())).toBe('Titles change hands Sunday at 7 PM.');
    expect(nextLine(at, new Date(2030, 2, 3, 9).getTime())).toBe('Titles change hands today at 7 PM.');
    expect([...titlesByPerson([title(), title({ key: 'late', holder: ANA }), title({ key: 'maybe', active: false, holder: DEV })])]).toEqual([['ana', ['Best Host', 'Never On Time']]]);
  });

  it('gives Home’s one card to Sunday ahead of a question, but behind a plan that needs you', () => {
    const now = Date.parse('2030-01-01T12:00:00Z');
    const plan = (myResponse: 'yes' | null) => ({ startsAt: '2030-01-09T12:00:00Z', myResponse }) as never;
    expect(cardFor(plan(null), {} as never, sunday(), now)).toBe('plan');
    expect(cardFor(plan('yes'), {} as never, sunday(), now)).toBe('sunday');
  });

  it('leads from an alert to the right place', () => {
    const base = { id: 'n', createdAt: '', readAt: null, detail: null, postId: null, replyId: null, threadId: null, invitationId: null, actor: ANA, bubble: { id: 'b-1', name: 'Supper' }, event: null };
    expect(describeNotification({ ...base, kind: 'sunday' } as Notification)).toMatchObject({ title: 'Sunday’s results are in', detail: 'Supper', href: { pathname: '/sunday/[bubbleId]' } });
    expect(describeNotification({ ...base, kind: 'lore' } as Notification)).toMatchObject({ title: 'Ana made something you said Lore', href: { params: { tab: 'lore' } } });
    expect(pushDestination({ kind: 'sunday', bubbleId: 'b-1' })).toEqual({ pathname: '/sunday/[bubbleId]', params: { bubbleId: 'b-1' } });
    expect(pushDestination({ kind: 'lore', bubbleId: 'b-1' })).toEqual({ pathname: '/feed/[id]', params: { id: 'b-1', tab: 'lore' } });
    expect(pushDestination({ kind: 'sunday' })).toBe('/notifications');
    expect([asTab('lore'), asTab('posts'), asTab('nope'), asTab(undefined)]).toEqual(['lore', 'posts', 'chat', 'chat']);
  });
});

describe('the titles page', () => {
  it('shows who holds what and lets you turn one down', async () => {
    mockApi.passTitle.mockResolvedValue(undefined as never);
    render(<Titles />);
    expect(await button('Best Host. Ana, 3 nights hosted. Dev has 1.')).toBeTruthy();
    expect(screen.getByLabelText('Got together in 1 of 2 weeks so far')).toBeTruthy();
    await choose(/^Best Host/, 'Never give this one to me');
    expect(mockApi.passTitle).toHaveBeenCalledWith('b-1', 'host', true);
    expect(sheet.mock.calls[0]![0].options).toEqual(['Never give this one to me', 'Cancel']);
    expect(mockApi.getTitles).toHaveBeenCalledTimes(2);
    await press('See Sunday’s results');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/sunday/[bubbleId]', params: { bubbleId: 'b-1' } });
  });

  it('lets hosts rename, drop and bring back', async () => {
    mockAccount = { ...mockAccount, bubbles: [bubble('admin')] };
    mockApi.setTitle.mockResolvedValue(undefined as never);
    mockApi.getTitles.mockResolvedValue(titlesPage([title({ name: 'The Boss' }), title({ key: 'late', active: false, holder: null })]));
    jest.spyOn(Alert, 'prompt').mockImplementationOnce((_t, _m, buttons) => (buttons as { onPress?(text: string): void }[])[1]!.onPress!('Chef'));
    render(<Titles />);
    await choose(/^The Boss/, 'Rename it');
    expect(mockApi.setTitle).toHaveBeenLastCalledWith('b-1', 'host', 'Chef', true);
    await choose(/^The Boss/, 'Drop it for everyone');
    expect(mockApi.setTitle).toHaveBeenLastCalledWith('b-1', 'host', 'The Boss', false);
    await choose(/^Never On Time$/, 'Bring it back');
    expect(mockApi.setTitle).toHaveBeenLastCalledWith('b-1', 'late', '', true);
  });

  it('hides dropped titles from everyone else, and says when it can’t load', async () => {
    mockApi.getTitles.mockResolvedValueOnce(titlesPage([title({ key: 'late', active: false, holder: null })], { last: null }));
    const { unmount } = render(<Titles />);
    expect(await screen.findByText('Titles are off in this bubble.')).toBeTruthy();
    expect(screen.queryByText('Never On Time')).toBeNull();
    expect(screen.queryByRole('button', { name: 'See Sunday’s results' })).toBeNull();
    unmount();
    mockApi.getTitles.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    render(<Titles />);
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    await press('Try again');
    expect(await button(/^Best Host/)).toBeTruthy();
  });

  it('puts titles under people’s names', () => {
    render(<PeopleStrip bubble={bubble()} userId="me" busy={false} titles={new Map([['ana', ['Best Host', 'Never On Time']]])} onSetRole={jest.fn()} onRemove={jest.fn()} onOpen={jest.fn()} onMessage={jest.fn()} />);
    expect(screen.getByText('Best Host')).toBeTruthy();
  });
});

describe('Sunday', () => {
  it('waits on Home and opens the results', async () => {
    mockApi.listSundays.mockResolvedValue([sunday()]);
    render(<Home />);
    expect(await screen.findByText('You took Taste Maker from Dev')).toBeTruthy();
    expect(screen.getByText('Supper, Sunday’s results')).toBeTruthy();
    await press('See who else moved');
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/sunday/[bubbleId]', params: { bubbleId: 'b-1' } });
  });

  it('never holds Home up when results can’t be read', async () => {
    mockApi.listSundays.mockRejectedValue(new Error('fetch failed'));
    render(<Home />);
    expect(await screen.findByText('Nothing planned yet')).toBeTruthy();
  });

  it('tells the story of the week', async () => {
    mockApi.getSunday.mockResolvedValue(sunday());
    render(<SundayResults />);
    expect(await screen.findByText('You took Taste Maker from Dev')).toBeTruthy();
    expect(screen.getByText('Picked 4 times.')).toBeTruthy();
    expect(screen.getByText('Dev is Best Host')).toBeTruthy();
    expect(screen.getByText('Best Host was Ana’s.')).toBeTruthy();
    expect(screen.queryByText(/Never On Time/)).toBeNull();
    expect(screen.getByText('You got together twice this week.')).toBeTruthy();
    await press('See all titles');
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/titles/[bubbleId]', params: { bubbleId: 'b-1' } });
  });

  it('leads into the season at the end of one', async () => {
    mockApi.getSunday.mockResolvedValue(sunday({ number: 8, marks: season().marks }));
    render(<SundayResults />);
    await press('Look back at season one');
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/season/[bubbleId]', params: { bubbleId: 'b-1', number: '1' } });
  });

  it('says so when there is nothing yet, and offers another go after a failure', async () => {
    mockApi.getSunday.mockResolvedValueOnce(null);
    const { unmount } = render(<SundayResults />);
    expect(await screen.findByText('No results yet')).toBeTruthy();
    unmount();
    mockApi.getSunday.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValueOnce(sunday());
    render(<SundayResults />);
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    await press('Try again');
    expect(await screen.findByText('You took Taste Maker from Dev')).toBeTruthy();
  });

  it('sums up a season', async () => {
    mockParams = { bubbleId: 'b-1', number: '1' };
    mockApi.listSeasons.mockResolvedValue([season()]);
    render(<SeasonPage />);
    expect(await screen.findByText('You got together in 6 of 8 weeks.')).toBeTruthy();
    expect(screen.getByText('212')).toBeTruthy();
    expect(screen.getByText('Best Host')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Never On Time')).toBeTruthy();
    await press('Close');
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('Lore', () => {
  it('keeps seasons in their place in the history', () => {
    const old = lore('l-old', { createdAt: '2030-01-10T12:00:00Z' });
    const fresh = lore('l-new');
    expect(historyOf([fresh, old], [season()], true).map((r) => r.key)).toEqual(['l-new', 'season-1', 'l-old']);
    expect(historyOf([fresh], [season()], false).map((r) => r.key)).toEqual(['l-new']);
    expect(historyOf([], [season()], true).map((r) => r.key)).toEqual(['season-1']);
    expect([quoted(fresh), quoted({ text: 'The Lisbon incident', saidBy: null }), quoted({ text: '', saidBy: DEV })]).toEqual(['“I’ll be there in five.”', 'The Lisbon incident', '']);
    expect([keptBy(fresh, 'me'), keptBy(fresh, 'ana'), keptBy({ addedBy: null }, 'me')]).toEqual(['Kept by Ana', 'Kept by you', 'Lore']);
  });

  const openTab = async (tab: string) => {
    mockParams = { id: 'b-1' };
    render(<BubbleScreen />);
    await act(async () => fireEvent.press(await screen.findByRole('tab', { name: tab })));
  };

  it('has its own place in a bubble, with posts tucked inside', async () => {
    mockApi.listLore.mockResolvedValue({ items: [lore('l-1'), lore('l-2', { text: 'The Lisbon incident', saidBy: null, context: '', canRemove: false })], nextCursor: null });
    mockApi.listSeasons.mockResolvedValue([season()]);
    mockApi.removeLore.mockResolvedValue(undefined as never);
    await openTab('Lore');
    expect(await screen.findByText('“I’ll be there in five.”')).toBeTruthy();
    expect(screen.getByText('The Lisbon incident')).toBeTruthy();
    await press(/^Season one/);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/season/[bubbleId]', params: { bubbleId: 'b-1', number: '1' } });
    await press(/^The Lisbon incident/);
    expect(sheet.mock.calls.at(-1)![0]).toMatchObject({ title: 'Kept by Ana', options: ['Report', 'Cancel'] });
    await choose(/^“I’ll be there/, 'Take it out of Lore');
    expect(mockApi.removeLore).toHaveBeenCalledWith('l-1');
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'The Tea' })));
    expect(await screen.findByText(/^No tea yet/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Lore', selected: true })).toBeTruthy();
  });

  it('lets a photo be held like any message, and leaves it openable once kept', async () => {
    const attachments = [{ id: 'a-1', kind: 'image', path: 'b-1/a-1.jpg', mime: 'image/jpeg', byteSize: 10, width: 4, height: 3, durationMs: null }] as unknown as ChatMessage['attachments'];
    mockParams = { id: 'b-1' };
    mockApi.getChat.mockResolvedValue({ messages: [message({ body: '', attachments })], nextBefore: null, newestSeq: 1, readSeq: 1, unread: 0 });
    mockApi.listLore.mockResolvedValue({ items: [lore('l-1', { text: '', attachments })], nextCursor: null });
    render(<BubbleScreen />);
    const tiles = () => screen.getAllByRole('button', { name: 'Photo 1 of 1. Open' });
    await waitFor(() => expect(tiles()).not.toHaveLength(0));
    fireEvent(tiles().at(-1)!, 'longPress');
    fireEvent.press(screen.getByRole('button', { name: 'Make it Lore' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/keep/[bubbleId]', params: { bubbleId: 'b-1', messageId: 'm-1', quote: '', by: 'Dev' } });
    await act(async () => fireEvent.press(screen.getByRole('tab', { name: 'Lore' })));
    expect(await button(/^A photo or video. Dev. Arrived 94/)).toBeTruthy();
    fireEvent(tiles().at(-1)!, 'longPress');
    expect(sheet.mock.calls.at(-1)![0]).toMatchObject({ title: 'Kept by Ana' });
  });

  it('explains itself when empty', async () => {
    await openTab('Lore');
    expect(await screen.findByText('Nothing legendary yet')).toBeTruthy();
    await press('Write down some Lore');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/keep/[bubbleId]', params: { bubbleId: 'b-1' } });
  });

  it('is one long press away in the chat, once per message', async () => {
    mockParams = { id: 'b-1' };
    mockApi.getChat.mockResolvedValue({ messages: [message({ id: 'm-2', seq: 2, body: 'Old news', lore: true }), message()], nextBefore: null, newestSeq: 2, readSeq: 2, unread: 0 });
    render(<BubbleScreen />);
    fireEvent(await button(/Soup is a drink$/), 'longPress');
    fireEvent.press(screen.getByRole('button', { name: 'Make it Lore' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/keep/[bubbleId]', params: { bubbleId: 'b-1', messageId: 'm-1', quote: 'Soup is a drink', by: 'Dev' } });
    fireEvent(await button(/Old news, kept as Lore$/), 'longPress');
    expect(screen.queryByRole('button', { name: 'Make it Lore' })).toBeNull();
  });

  it('keeps a message with its story', async () => {
    mockParams = { bubbleId: 'b-1', messageId: 'm-1', quote: 'Soup is a drink', by: 'Dev' };
    mockApi.keepAsLore.mockResolvedValue(lore('l-1'));
    render(<Keep />);
    expect(screen.getByText('“Soup is a drink”')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('The story, if it needs one'), 'He had three');
    await press('Make it Lore');
    expect(mockApi.keepAsLore).toHaveBeenCalledWith('m-1', 'He had three');
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('writes down what nobody typed, and stays put when it fails', async () => {
    mockApi.writeLore.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValueOnce(lore('l-1'));
    render(<Keep />);
    expect(screen.getByRole('button', { name: 'Make it Lore' })).toBeDisabled();
    fireEvent.changeText(screen.getByLabelText('What was said, or what happened'), 'Never again');
    fireEvent.press(screen.getByRole('checkbox', { name: 'Dev said it' }));
    expect(within(screen.getByRole('checkbox', { name: 'Dev said it', checked: true })).getByText('Dev')).toBeTruthy();
    await press('Make it Lore');
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    await press('Make it Lore');
    const [first, second] = mockApi.writeLore.mock.calls.map(([input]) => input);
    expect(first).toMatchObject({ bubbleId: 'b-1', text: 'Never again', saidBy: 'dev', context: '' });
    expect(second!.requestId).toBe(first!.requestId);
    expect(mockBack).toHaveBeenCalled();
  });
});
