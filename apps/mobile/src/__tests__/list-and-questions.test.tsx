import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type Bubble, type EventSummary, type ListItem, type Question } from '@bubble/shared';

import AddToList from '@/app/(signed-in)/add-to-list/[bubbleId]';
import Compare from '@/app/(signed-in)/compare/[bubbleId]';
import BubbleScreen from '@/app/(signed-in)/feed/[id]';
import QuestionScreen from '@/app/(signed-in)/question/[bubbleId]';
import WriteQuestion from '@/app/(signed-in)/write-question/[bubbleId]';
import { api, media } from '@/lib/supabase';
import { filled, fitsList, photoOf, standing, starsLine, takersOf } from '@/list/rules';
import { answeredLine, askedWhen, cardFor, dayLabel, inOneLine, nextQuestion, tally } from '@/questions/rules';

jest.mock('@/lib/supabase', () => ({
  api: {
    getChat: jest.fn(), markChatRead: jest.fn(), listBubbleActivity: jest.fn(), markBubbleSeen: jest.fn(),
    getList: jest.fn(), addListItem: jest.fn(), removeListItem: jest.fn(), nextListPair: jest.fn(), pickListItem: jest.fn(),
    listQuestions: jest.fn(), listPastQuestions: jest.fn(), answerQuestion: jest.fn(), writeQuestion: jest.fn(), removeQuestion: jest.fn(),
  },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn() },
}));
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: (...args: unknown[]) => mockPush(...args), back: () => mockBack(), replace: (...args: unknown[]) => mockReplace(...args), canGoBack: () => true };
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
let mockBubbles: Bubble[] = [];
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: mockBubbles }, refresh: jest.fn() }) }));

const mockApi = jest.mocked(api);
const bubble = (role: 'admin' | 'member', names = ['Mary', 'Dev']): Bubble => ({
  id: 'b-1', name: 'Supper', description: '', vibe: 'chill', look: { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null }, role, invitations: [], inviteReplies: [], referrals: [], merge: null,
  members: [{ userId: 'u-me', displayName: 'Ada', role }, ...names.map((displayName) => ({ userId: `u-${displayName.toLowerCase()}`, displayName, role: 'member' as const }))],
});
const item = (title: string, overrides: Partial<ListItem> = {}): ListItem => ({
  id: `i-${title}`, category: 'food', title, rank: null, picks: 0, wins: 0, postId: null, createdAt: '2030-01-01T00:00:00Z', addedBy: { userId: 'u-mary', displayName: 'Mary' }, takes: [], ...overrides,
});
const mott = item('Mott', { rank: 1, picks: 5, wins: 4 });
const joe = item('Joe', { rank: 2, picks: 3, wins: 1, addedBy: { userId: 'u-me', displayName: 'Ada' } });
const take = (who: string, overrides: Partial<ListItem['takes'][number]> = {}): ListItem['takes'][number] => ({
  postId: `p-${who}`, by: { userId: `u-${who.toLowerCase()}`, displayName: who }, body: '', rating: null, createdAt: '2030-01-01T00:00:00Z', attachments: [], ...overrides,
});
const dune = item('Dune', {
  category: 'books',
  takes: [
    take('Dev', { rating: 4, body: 'Slow start', attachments: [{ id: 'f-1', path: 'b-1/f-1', contentType: 'image/jpeg', byteSize: 1, durationMs: null, width: 3, height: 4 }] }),
    take('Mary', { rating: 5 }),
  ],
});
const question = (overrides: Partial<Question> = {}): Question => ({
  id: 'q-1', bubbleId: 'b-1', day: '2030-01-02', open: true, kind: 'who', prompt: 'Who would you call at 3am?', author: null,
  options: [{ key: 'u-me', label: 'Ada' }, { key: 'u-dev', label: 'Dev' }, { key: 'u-mary', label: 'Mary' }], mine: null, answered: 1, answers: null, ...overrides,
});
const told = question({ mine: 'u-dev', answered: 3, answers: [
  { key: 'u-me', userId: 'u-mary', displayName: 'Mary' }, { key: 'u-dev', userId: 'u-me', displayName: 'Ada' }, { key: 'u-dev', userId: 'u-dev', displayName: 'Dev' },
] });

const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
const alert = jest.spyOn(Alert, 'alert');
const pickLabel = (label: string): typeof ActionSheetIOS.showActionSheetWithOptions => (options, callback) => callback(options.options.indexOf(label));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: 'b-1', bubbleId: 'b-1' };
  mockBubbles = [bubble('member')];
  mockApi.listBubbleActivity.mockResolvedValue([]);
  mockApi.getChat.mockResolvedValue({ messages: [], nextBefore: null, newestSeq: 0, readSeq: 0, unread: 0 });
  mockApi.listQuestions.mockResolvedValue([question()]);
  mockApi.listPastQuestions.mockResolvedValue([]);
  mockApi.getList.mockResolvedValue([]);
  jest.mocked(media.signedUrls).mockResolvedValue({});
  alert.mockImplementation(() => undefined);
});

describe('list rules', () => {
  it('opens on the fullest ranking and leaves out empty ones', () => {
    expect(filled([item('Heat', { category: 'watch' }), mott, joe])).toEqual(['food', 'watch']);
    expect(filled([])).toEqual([]);
  });

  it('says how a thing is doing, and which messages could be a thing', () => {
    expect(standing(mott)).toBe('Won 4 of 5');
    expect(standing(item('New'))).toBe('Not compared yet');
    expect([fitsList('Lucali'), fitsList('  '), fitsList('x'.repeat(81))]).toEqual([true, false, false]);
  });
});

describe('what people said about a thing', () => {
  it('sums it up in one line', () => {
    expect(starsLine(dune)).toBe('★ 4.5 from 2 people');
    expect(starsLine({ takes: [take('Dev', { rating: 4 })] })).toBe('★ 4');
    expect(starsLine({ takes: [take('Dev')] })).toBeNull();
    expect(takersOf(dune, 'u-dev')).toBe('You and Mary');
    expect([photoOf(dune)?.id, photoOf(mott)]).toEqual(['f-1', null]);
  });
});

describe('question rules', () => {
  it('counts what everyone said, most popular first, and calls you “You”', () => {
    expect(tally(told, 'u-me').map((row) => [row.label, row.names])).toEqual([['Dev', ['You', 'Dev']], ['You', ['Mary']]]);
    const either = question({ kind: 'either', options: [{ key: 'a', label: 'Yes' }, { key: 'b', label: 'No' }], answers: [] });
    expect(tally(either, 'u-me').map((row) => [row.label, row.share])).toEqual([['Yes', 0], ['No', 0]]);
  });

  it('says how many have answered without saying who', () => {
    expect(answeredLine(question({ answered: 0 }), 3)).toBe('Be the first to answer.');
    expect(answeredLine(question({ answered: 2 }), 3)).toBe('2 have answered. Answer to see.');
    expect(answeredLine({ ...told, answered: 1 }, 3)).toContain('You’re first.');
    expect(answeredLine({ ...told, answered: 2 }, 3)).toBe('2 of 3 have answered.');
    expect(answeredLine(told, 3)).toBe('Everyone has answered.');
  });

  it('puts one card on Home: a plan that needs you, then a question, then the next plan', () => {
    const now = Date.parse('2030-01-01T12:00:00Z');
    const plan = (startsAt: string | null, myResponse: EventSummary['myResponse']) => ({ startsAt, myResponse }) as EventSummary;
    expect(cardFor(plan('2030-01-09T12:00:00Z', null), question(), undefined, now)).toBe('plan');
    expect(cardFor(plan('2030-01-09T12:00:00Z', 'yes'), question(), undefined, now)).toBe('question');
    expect(cardFor(plan('2030-01-02T09:00:00Z', 'yes'), question(), undefined, now)).toBe('plan');
    expect(cardFor(plan('2030-01-09T12:00:00Z', 'yes'), undefined, undefined, now)).toBe('plan');
    expect(cardFor(undefined, question(), undefined, now)).toBe('question');
    expect(cardFor(undefined, undefined, undefined, now)).toBe('none');
  });

  it('asks the one with the most answers waiting, and never one you have answered', () => {
    const [a, b] = [{ ...bubble('member'), id: 'b-1' }, { ...bubble('member'), id: 'b-2' }];
    const other = question({ id: 'q-2', bubbleId: 'b-2', answered: 2 });
    expect(nextQuestion([question(), other], [a, b])?.id).toBe('q-2');
    expect(nextQuestion([question(), { ...other, mine: 'u-dev' }], [a, b])?.id).toBe('q-1');
    expect(nextQuestion([told], [a, b])).toBeUndefined();
  });

  it('names days by the bubble’s own day, and keeps a choice readable in one line', () => {
    expect(dayLabel('2030-01-01', '2030-01-02')).toBe('Yesterday');
    expect(dayLabel('2029-12-31', '2030-01-02')).toBe('Mon, Dec 31');
    expect(dayLabel('2030-01-01', undefined)).toBe('Tue, Jan 1');
    expect(askedWhen(0)).toBe('It’s the next one everyone gets.');
    expect(askedWhen(1)).toBe('Everyone gets it after the one already waiting.');
    expect(inOneLine(question({ kind: 'either', options: [{ key: 'a', label: 'Window' }, { key: 'b', label: 'Aisle' }] }))).toBe('Window or Aisle?');
  });
});

describe('the List in a bubble', () => {
  beforeEach(() => {
    mockParams = { id: 'b-1', tab: 'list' };
  });

  it('starts from nothing', async () => {
    render(<BubbleScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Add the first thing' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/add-to-list/[bubbleId]', params: { bubbleId: 'b-1' } });
  });

  it('shows the ranking, switches between rankings and compares a new thing', async () => {
    const golden = item('Golden');
    mockApi.getList.mockResolvedValue([mott, joe, golden, item('Heat', { category: 'watch' })]);
    render(<BubbleScreen />);
    expect(await screen.findByRole('button', { name: 'Number 1, Mott, Won 4 of 5' })).toBeTruthy();
    expect(screen.getByText('Won 1 of 3 · from you')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'New, Golden, Not compared yet' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/compare/[bubbleId]', params: { bubbleId: 'b-1', category: 'food', itemId: 'i-Golden' } });
    fireEvent.press(screen.getByRole('button', { name: 'Pick a favorite' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/compare/[bubbleId]', params: { bubbleId: 'b-1', category: 'food' } });
    fireEvent.press(screen.getByRole('radio', { name: 'Watching' }));
    expect(screen.getByText('Heat')).toBeTruthy();
    // One thing has nothing to be compared with.
    expect(screen.queryByRole('button', { name: 'Pick a favorite' })).toBeNull();
  });

  it('lets you take off what you added, and report what others did', async () => {
    mockApi.getList.mockResolvedValue([mott, joe]);
    mockApi.removeListItem.mockResolvedValue(undefined as never);
    render(<BubbleScreen />);
    sheet.mockImplementationOnce(() => undefined);
    fireEvent.press(await screen.findByRole('button', { name: /^Number 1/ }));
    expect(sheet.mock.calls[0]![0].options).toEqual(['Compare it', 'Report', 'Cancel']);
    sheet.mockImplementationOnce(pickLabel('Report'));
    fireEvent.press(screen.getByRole('button', { name: /^Number 1/ }));
    expect(await screen.findByText('Report this List entry')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    sheet.mockImplementationOnce(pickLabel('Take it off the List'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: /^Number 2/ })));
    expect(mockApi.removeListItem).toHaveBeenCalledWith('i-Joe');
  });

  it('opens what everyone said about a thing, and can still take it to a comparison', async () => {
    mockApi.getList.mockResolvedValue([dune, item('Emma', { category: 'books' })]);
    jest.mocked(media.signedUrls).mockResolvedValue({ 'b-1/f-1': 'https://files/f-1' });
    render(<BubbleScreen />);
    expect(await screen.findByText('★ 4.5 from 2 people · Dev and Mary')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'New, Dune, ★ 4.5 from 2 people' }));
    expect(screen.getByText('Slow start')).toBeTruthy();
    expect(screen.getByText('Really good')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Photo 1 of 1. Open' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rank it' })).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('adds a message from the chat', async () => {
    mockParams = { id: 'b-1' };
    mockApi.getChat.mockResolvedValue({ nextBefore: null, newestSeq: 1, readSeq: 1, unread: 0, messages: [{ id: 'm-1', bubbleId: 'b-1', seq: 1, senderId: 'u-mary', senderName: 'Mary', body: 'Lucali', createdAt: '2030-01-01T00:00:00Z', replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, update: null, plan: null, attachments: [] }] });
    render(<BubbleScreen />);
    fireEvent(await screen.findByRole('button', { name: /Lucali$/ }), 'longPress');
    fireEvent.press(screen.getByRole('button', { name: 'Put it on the List' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/add-to-list/[bubbleId]', params: { bubbleId: 'b-1', title: 'Lucali' } });
  });
});

describe('adding and comparing', () => {
  it('keeps the words when it is already there, and goes on to place a new thing', async () => {
    mockApi.addListItem.mockRejectedValueOnce(new BubbleError('already_listed', 'That’s already on the List.')).mockResolvedValueOnce(item('Lucali'));
    mockApi.nextListPair.mockResolvedValue({ a: item('Lucali'), b: mott });
    render(<AddToList />);
    fireEvent.changeText(screen.getByLabelText('What is it?'), 'Mott');
    fireEvent.press(screen.getByRole('button', { name: 'Add to the List' }));
    expect(await screen.findByText('That’s already on the List.')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('What is it?'), 'Lucali');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add to the List' })));
    const [first, second] = mockApi.addListItem.mock.calls.map(([input]) => input);
    expect(second).toMatchObject({ bubbleId: 'b-1', category: 'food', title: 'Lucali' });
    expect(second!.requestId).not.toBe(first!.requestId);
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/compare/[bubbleId]', params: { bubbleId: 'b-1', category: 'food', itemId: 'i-Lucali' } });
  });

  it('goes back when there is nothing to compare it with', async () => {
    mockApi.addListItem.mockResolvedValue(item('Lucali'));
    mockApi.nextListPair.mockResolvedValue(null);
    render(<AddToList />);
    fireEvent.changeText(screen.getByLabelText('What is it?'), 'Lucali');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Add to the List' })));
    expect(mockBack).toHaveBeenCalled();
  });

  it('places a new thing in four picks and says where it landed', async () => {
    const lucali = item('Lucali');
    mockParams = { bubbleId: 'b-1', category: 'food', itemId: 'i-Lucali' };
    mockApi.nextListPair.mockResolvedValue({ a: lucali, b: mott });
    mockApi.pickListItem.mockResolvedValue(undefined as never);
    mockApi.getList.mockResolvedValue([{ ...lucali, rank: 1, picks: 4, wins: 4 }]);
    render(<Compare />);
    await screen.findByRole('button', { name: 'Choose Mott' });
    for (let n = 0; n < 4; n += 1) await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Choose Lucali' })));
    expect(mockApi.pickListItem).toHaveBeenCalledTimes(4);
    expect(mockApi.pickListItem).toHaveBeenCalledWith('i-Lucali', 'i-Mott');
    expect(screen.getByText('No. 1')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(mockBack).toHaveBeenCalled();
  });

  it('skips what you don’t know, and ends when nothing is left', async () => {
    mockParams = { bubbleId: 'b-1', category: 'food' };
    mockApi.nextListPair.mockResolvedValueOnce({ a: joe, b: mott }).mockResolvedValueOnce(null);
    render(<Compare />);
    await screen.findByRole('button', { name: 'Choose Mott' });
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'I can’t say' })));
    expect(mockApi.nextListPair).toHaveBeenLastCalledWith('b-1', 'food', { itemId: null, skip: ['i-Mott', 'i-Joe'] });
    expect(screen.getByText('That’s all for now')).toBeTruthy();
    expect(mockApi.pickListItem).not.toHaveBeenCalled();
  });

  it('keeps the pair when a pick doesn’t go through', async () => {
    mockParams = { bubbleId: 'b-1', category: 'food' };
    mockApi.nextListPair.mockResolvedValue({ a: joe, b: mott });
    mockApi.pickListItem.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
    render(<Compare />);
    fireEvent.press(await screen.findByRole('button', { name: 'Choose Joe' }));
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose Joe' })).toBeTruthy();
  });
});

describe('the daily question in a bubble', () => {
  it('hides the answers until you give yours', async () => {
    mockApi.answerQuestion.mockResolvedValue(told);
    render(<QuestionScreen />);
    expect(await screen.findByText('1 has answered. Answer to see.')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Answer Dev' })));
    expect(mockApi.answerQuestion).toHaveBeenCalledWith('q-1', 'u-dev');
    expect(screen.getByLabelText('Dev: You, Dev')).toBeTruthy();
    expect(screen.getByText('Everyone has answered.')).toBeTruthy();
  });

  it('shows the days before, and fetches further back', async () => {
    const past = Array.from({ length: 10 }, (_, n) => question({ id: `p-${n}`, day: `2029-12-${String(28 - n).padStart(2, '0')}`, prompt: `Past ${n}`, open: false, answers: told.answers }));
    mockApi.listPastQuestions.mockResolvedValueOnce(past).mockResolvedValueOnce([question({ id: 'p-last', day: '2029-12-01', prompt: 'The very first', open: false, answers: [] })]);
    render(<QuestionScreen />);
    expect(await screen.findByText('Past 9')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Show more' })));
    expect(mockApi.listPastQuestions).toHaveBeenLastCalledWith('b-1', { before: '2029-12-19', limit: 10 });
    expect(screen.getByText('The very first')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('lets a host remove what a member asked, but not the app’s own', async () => {
    mockBubbles = [bubble('admin')];
    const view = render(<QuestionScreen />);
    await screen.findByRole('button', { name: 'Answer Dev' });
    expect(screen.queryByRole('button', { name: 'Remove this question' })).toBeNull();
    view.unmount();
    mockApi.listQuestions.mockResolvedValue([question({ author: { userId: 'u-mary', displayName: 'Mary' } })]);
    mockApi.removeQuestion.mockResolvedValue(undefined as never);
    alert.mockImplementation((_title, _message, buttons) => buttons?.find((b) => b.text === 'Remove')?.onPress?.());
    render(<QuestionScreen />);
    expect(await screen.findByText('Supper · Mary asks')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Remove this question' }));
    await waitFor(() => expect(mockApi.removeQuestion).toHaveBeenCalledWith('q-1'));
  });

  it('writes one about a friend or with two choices', async () => {
    mockApi.writeQuestion.mockResolvedValue({ id: 'q-9', ahead: 2 });
    render(<WriteQuestion />);
    fireEvent.changeText(screen.getByLabelText('Your question'), 'Pineapple?');
    fireEvent.press(screen.getByRole('radio', { name: 'Pick one of two' }));
    expect(screen.getByRole('button', { name: 'Ask Supper' }).props.accessibilityState.disabled).toBe(true);
    fireEvent.changeText(screen.getByLabelText('First choice'), 'Yes');
    fireEvent.changeText(screen.getByLabelText('Second choice'), 'No');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Ask Supper' })));
    expect(mockApi.writeQuestion).toHaveBeenCalledWith({ kind: 'either', bubbleId: 'b-1', prompt: 'Pineapple?', a: 'Yes', b: 'No', requestId: expect.any(String) });
    expect(mockBack).toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith('Your question is in', 'Everyone gets it after the 2 already waiting.');
  });

  it('only offers two choices when there are two of you', () => {
    mockBubbles = [bubble('member', ['Mary'])];
    render(<WriteQuestion />);
    expect(screen.queryByRole('radio', { name: 'Pick a friend' })).toBeNull();
    expect(screen.getByLabelText('First choice')).toBeTruthy();
  });
});
