import type { Front } from '@bubble/shared';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import FrontScreen from '@/app/(signed-in)/front/[id]';
import { toDateString } from '@/events/rules';
import { daysFrom } from '@/plans/Calendar';
import { fromServer, ME, names, ranked, scoreOf } from '@/front/store';
import { naming, pieces, sending, tagged, whereIs } from '@/front/tags';
import { uploadAll } from '@/front/upload';
import { api, media, postReader } from '@/lib/supabase';
import type { PreparedFile } from '@/media/rules';

jest.mock('@/lib/supabase', () => ({
  api: { getFront: jest.fn(), markBubbleSeen: jest.fn(), setReaction: jest.fn(), startAlbum: jest.fn(), postToFront: jest.fn(), createEvent: jest.fn(), setRsvp: jest.fn(), addReply: jest.fn(), beginUpload: jest.fn(), wantThing: jest.fn(), scoreThing: jest.fn(), setThingList: jest.fn(), offerHelp: jest.fn(), voteInPoll: jest.fn(), replyWithRec: jest.fn(), writeLore: jest.fn(), listBubbleCards: jest.fn(() => Promise.resolve([])), listGames: jest.fn(() => Promise.resolve([])) },
  coverArt: { find: jest.fn(() => Promise.resolve({ available: false })) },
  postReader: { read: jest.fn() },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn(() => Promise.resolve({})) },
}));
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const fade = { duration: () => fade };
  return { __esModule: true, default: { View }, FadeIn: fade, FadeOut: fade };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Redirect: () => null,
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ setOptions: jest.fn() }),
    useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true, replace: mockReplace }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
  };
});
const B = '00000000-0000-4000-8000-00000000b001';
const B2 = '00000000-0000-4000-8000-00000000b002';
const [ANA, BOB, POST, PLAN, EVENT, THING] = [1, 2, 3, 4, 5, 6].map((n) => `00000000-0000-4000-8000-00000000000${n}`) as [string, string, string, string, string, string];
const mockAna = ANA;
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: mockAna } } }) }));
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: { bubbles: ['1', '2'].map((n) => ({ id: `00000000-0000-4000-8000-00000000b00${n}`, name: 'Supper', look: { theme: 'cherry', nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null }, merge: null, members: [] })) } }),
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `11111111-1111-4111-8111-${String((mockIds += 1)).padStart(12, '0')}` }));

const mockApi = jest.mocked(api);
const mockMedia = jest.mocked(media);
const tea = (over = {}): Front['posts'][number] => ({ id: POST, kind: 'tea', by: BOB, at: new Date().toISOString(), title: 'I got the job', body: '', photos: [], thingId: null, tags: [], asks: false, helpers: [], canRemove: false, loves: [], reacts: {}, replies: [], plan: null, flair: null, poll: null, ...over });
const front = (over: Partial<Front> = {}): Front => ({ people: [{ id: ANA, name: 'Ana', here: true }, { id: BOB, name: 'Bob', here: true }], posts: [], things: [], albums: [], lines: [], ...over });

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: B };
  mockApi.getFront.mockResolvedValue(front());
  mockApi.markBubbleSeen.mockResolvedValue(undefined);
  mockMedia.signedUrls.mockResolvedValue({});
  jest.mocked(postReader.read).mockResolvedValue({ available: false });
});

describe('what the server sends', () => {
  it('turns whoever is signed in into you, and leaves new photos out of Lately', async () => {
    render(<FrontScreen />);
    await screen.findByText('Nothing yet');
    const photo = (n: number, by: string, at: string) => ({ id: `${POST}${n}`, path: `p${n}`, contentType: 'image/jpeg' as const, byteSize: 1, durationMs: null, width: 1, height: 1, by, at });
    const data = fromServer(front({
      things: [{ id: THING, list: 'Movies', title: 'Past Lives', by: BOB, photo: null, scores: [{ by: ANA, n: 5, text: '' }, { by: BOB, n: 4, text: '' }], wants: [] }],
      albums: [{ id: EVENT, title: 'Big Sur', at: '2030-01-01T12:00:00Z', canRename: true, photos: [photo(1, ANA, '2030-01-02T12:00:00Z'), photo(2, ANA, '2030-01-02T12:05:00Z'), photo(3, BOB, '2030-01-02T12:00:00Z')] }],
    }));
    expect(data.members).toEqual([ME, BOB]);
    expect(scoreOf(data.items[0]!)).toBe(4.5);
    expect(ranked(data.items, 'Movies')).toHaveLength(1);
    expect(data.posts).toEqual([]);
    expect(data.albums[0]!.photos.map((p) => p.by)).toEqual([ME, ME, BOB]);
    expect(names([BOB, ME])).toBe('You and Bob');
  });
});

describe('the page', () => {
  it('says so when it can’t load, and tries again', async () => {
    mockParams = { id: B2 };
    mockApi.getFront.mockRejectedValueOnce(new Error('Network request failed'));
    render(<FrontScreen />);
    fireEvent.press(await screen.findByText('Try again'));
    expect(await screen.findByText('Nothing yet')).toBeTruthy();
  });

  it('shows a heart right away and takes it back when it doesn’t go through', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockApi.getFront.mockResolvedValue(front({ posts: [tea()] }));
    mockApi.setReaction.mockRejectedValue(new Error('Network request failed'));
    render(<FrontScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Heart' }));
    expect(screen.getByRole('button', { name: 'Take back your heart' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Heart' })).toBeTruthy();
    expect(alert).toHaveBeenCalledWith('That didn’t go through', expect.any(String));
    alert.mockRestore();
  });

  it('lets others say they can help', async () => {
    const ask = (helpers: string[]) => tea({ title: 'Does anyone have a ladder?', asks: true, helpers });
    mockApi.getFront.mockResolvedValueOnce(front({ posts: [ask([])] })).mockResolvedValue(front({ posts: [ask([ANA])] }));
    mockApi.offerHelp.mockResolvedValue(undefined as never);
    render(<FrontScreen />);
    fireEvent.press(await screen.findByText('I can help'));
    expect(await screen.findByText('You’re helping')).toBeTruthy();
    await waitFor(() => expect(mockApi.offerHelp).toHaveBeenCalledWith(POST, true));
    await act(async () => undefined);
  });

  it('answers a plan, and a second tap takes the answer back', async () => {
    const plan = (going: string[]) => tea({ id: PLAN, kind: 'plan', title: 'Dumplings', plan: { eventId: EVENT, date: '2099-01-02', time: '20:00', place: 'Bob’s', going, unsure: [] } });
    mockApi.getFront.mockResolvedValueOnce(front({ posts: [plan([])] })).mockResolvedValue(front({ posts: [plan([ANA])] }));
    mockApi.setRsvp.mockResolvedValue({} as never);
    render(<FrontScreen />);
    fireEvent.press(await screen.findByText('I’m in'));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenLastCalledWith(EVENT, 'yes'));
    fireEvent.press(await screen.findByText('You’re in'));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenLastCalledWith(EVENT, null));
    await act(async () => undefined);
  });
});

describe('tagging', () => {
  const type = async (words: string) => fireEvent.changeText(await screen.findByLabelText('What’s new?'), words);

  it('shows faces after an @, and tells whoever was picked', async () => {
    mockParams = { id: B, s: 'write' };
    mockApi.postToFront.mockResolvedValue(POST);
    render(<FrontScreen />);
    await type('Dinner with @b');
    fireEvent.press(await screen.findByRole('button', { name: 'Tag Bob' }));
    expect(screen.queryByRole('button', { name: 'Tag Bob' })).toBeNull();
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockApi.postToFront).toHaveBeenCalledWith(expect.objectContaining({ headline: 'Dinner with Bob', tags: [{ userId: BOB, said: 'Bob' }] })));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('offers to tag a name typed without the @, and lets go of it when the name does', async () => {
    mockParams = { id: B, s: 'write' };
    mockApi.postToFront.mockResolvedValue(POST);
    jest.mocked(postReader.read).mockImplementation(({ text }) => Promise.resolve({ available: true as const, reading: { thing: null, unnamed: '', list: '', names: [], ask: false, plan: false, people: text.includes('Bob') ? [{ said: 'Bob', name: 'Bob' }] : [] } }));
    render(<FrontScreen />);
    await type('Dinner with Bob');
    fireEvent.press(await screen.findByText('Tag Bob'));
    expect(screen.getByText(/Tells/)).toBeTruthy();
    await type('Dinner with Bobby');
    expect(screen.queryByText(/Tells/)).toBeNull();
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockApi.postToFront).toHaveBeenCalledWith(expect.objectContaining({ tags: [] })));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('asks whoever is tagged what they gave it, in one tap', async () => {
    const thing = { id: THING, list: 'Food', title: 'Lucali', by: BOB, photo: null, scores: [{ by: BOB, n: 5, text: '' }], wants: [] };
    mockApi.getFront.mockResolvedValue(front({ posts: [tea({ kind: 'rec', title: 'Lucali with Ana', thingId: THING, tags: [{ id: ANA, said: 'Ana' }] })], things: [thing] }));
    mockApi.scoreThing.mockResolvedValue(undefined);
    render(<FrontScreen />);
    expect(await screen.findByText('Your turn. How was it?')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: '4 of 5, Really good' }));
    expect(screen.queryByText('Your turn. How was it?')).toBeNull();
    await waitFor(() => expect(mockApi.scoreThing).toHaveBeenCalledWith(THING, 4, ''));
  });

  it('finds whole names only, and the longest one first', () => {
    const people = [{ id: '1', name: 'Sam' }, { id: '2', name: 'Sam Lee' }, { id: '3', name: 'Kim' }, { id: '4', name: 'Kim' }];
    expect(whereIs('Devon and Dev', 'Dev')).toBe(10);
    expect(tagged('with @sam lee and @Kim', [], people)).toEqual([{ id: '2', said: '@sam lee' }]);
    expect(sending('hi @Sam, @Sam Lee', [{ id: '2', said: '@Sam Lee' }]).text).toBe('hi @Sam, Sam Lee');
    expect(naming('a@b')).toBeNull();
    expect(pieces('Sam and Kim', [{ at: 8, said: 'Kim', what: 1 }, { at: 0, said: 'Sam', what: 2 }]).map((part) => part.text)).toEqual(['Sam', ' and ', 'Kim']);
  });
});

describe('the + button and plans', () => {
  it('drops a menu from the top to make a plan, a poll or add photos, and naming an album opens it', async () => {
    mockApi.startAlbum.mockResolvedValue(EVENT);
    const { unmount } = render(<FrontScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Make something' }));
    fireEvent.press(screen.getByRole('button', { name: 'Close the menu' }));
    expect(screen.queryByText('Create a poll')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Make something' }));
    fireEvent.press(screen.getByText('Create a poll'));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: { id: B, s: 'write', k: 'poll' } }));
    fireEvent.press(screen.getByRole('button', { name: 'Make something' }));
    fireEvent.press(screen.getByText('Add photos'));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: { id: B, s: 'write', k: 'photo' } }));
    fireEvent.press(screen.getByRole('button', { name: 'Make something' }));
    fireEvent.press(screen.getByText('Make a plan'));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: { id: B, s: 'write', k: 'plan' } }));
    unmount();
    mockParams = { id: B, s: 'write', k: 'album' };
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s the album for?'), ' Big Sur ');
    fireEvent.press(screen.getByText('Start'));
    await waitFor(() => expect(mockApi.startAlbum).toHaveBeenCalledWith(expect.objectContaining({ title: 'Big Sur' })));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/front/[id]', params: { id: B, s: 'album', x: EVENT } }));
  });

  it('counts what is coming up, and opens those plans', async () => {
    const plan = { eventId: EVENT, date: toDateString(new Date()), time: '23:59', place: '', going: [], unsure: [] };
    mockApi.getFront.mockResolvedValue(front({ posts: [tea({ id: PLAN, kind: 'plan', plan })] }));
    render(<FrontScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Upcoming plans, 1, one is waiting for your answer' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/plans', params: { bubbleId: B } });
  });

  it('starts on this week’s Sunday and reaches the last plan', () => {
    const days = daysFrom('2026-12-30', 5, '2027-02-10');
    expect(days[0]).toBe('2026-12-27');
    expect(days.length % 7).toBe(0);
    expect(days).toContain('2027-02-10');
    expect(daysFrom('2026-12-30', 5)).toHaveLength(35);
  });
});

describe('writing', () => {
  it('keeps the words on the screen when a post fails, and sends the same request the second time', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockParams = { id: B, s: 'write' };
    mockApi.postToFront.mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValueOnce(POST);
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s new?'), 'I got the job');
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(mockBack).not.toHaveBeenCalled();
    fireEvent.press(await screen.findByText('Post'));
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    const [first, second] = mockApi.postToFront.mock.calls;
    expect(second![0]).toEqual(first![0]);
    expect(first![0]).toMatchObject({ bubbleId: B, headline: 'I got the job', body: '', rec: null });
    alert.mockRestore();
  });

  it('offers to rate what it spots, and files nothing until somebody does', async () => {
    mockParams = { id: B, s: 'write' };
    const thing = { id: THING, list: 'Food', title: 'Din Tai Fung', by: ANA, photo: null, scores: [{ by: ANA, n: 4, text: '' }], wants: [] };
    mockApi.getFront.mockResolvedValueOnce(front()).mockResolvedValue(front({ posts: [tea({ by: ANA, kind: 'rec', title: 'We had dinner at din tai fung', thingId: THING })], things: [thing] }));
    mockApi.postToFront.mockResolvedValue(POST);
    jest.mocked(postReader.read).mockResolvedValue({ available: true, reading: { thing: { said: 'din tai fung', name: 'Din Tai Fung' }, unnamed: '', list: '', names: ['Food', 'Where to eat'], ask: false, plan: false, people: [] } });
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s new?'), 'We had dinner at din tai fung');
    fireEvent.press(await screen.findByText('Rate it'));
    expect(screen.getByLabelText('What are you rating?').props.value).toBe('Din Tai Fung');
    expect(screen.getByLabelText('Name the list').props.value).toBe('Food');
    expect(screen.queryByText(/and Food/)).toBeNull();
    const bubbles = screen.getByLabelText('Your rating');
    for (let n = 0; n < 4; n += 1) fireEvent(bubbles, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(screen.getByText('Really good')).toBeTruthy();
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.postToFront).toHaveBeenCalledWith(expect.objectContaining({ headline: 'We had dinner at din tai fung', ask: false, rec: { thing: 'Din Tai Fung', list: 'Food', score: 4 } }));
  });

  it('asks for the name when they left it out', async () => {
    mockParams = { id: B, s: 'write' };
    jest.mocked(postReader.read).mockResolvedValue({ available: true, reading: { thing: null, unnamed: 'movie', list: '', names: ['Movies'], ask: false, plan: false, people: [] } });
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s new?'), 'I watched a movie yesterday');
    fireEvent.press(await screen.findByText('Rate the movie'));
    expect(screen.getByPlaceholderText('Which movie?').props.value).toBe('');
    expect(screen.getByLabelText('Name the list').props.value).toBe('Movies');
  });

  it('takes the card away with the words it came from, but not one started by hand', async () => {
    mockParams = { id: B, s: 'write' };
    const unnamed = { thing: null, unnamed: 'movie', list: '', names: ['Movies'], ask: false, plan: false, people: [] };
    jest.mocked(postReader.read).mockResolvedValue({ available: true, reading: unnamed });
    render(<FrontScreen />);
    const words = await screen.findByLabelText('What’s new?');
    fireEvent.changeText(words, 'I watched a movie yesterday');
    fireEvent.press(await screen.findByText('Rate the movie'));
    fireEvent.changeText(words, '');
    expect(screen.queryByLabelText('Your rating')).toBeNull();

    fireEvent.changeText(words, 'I watched a movie yesterday');
    fireEvent.press(await screen.findByText('Rate the movie'));
    jest.mocked(postReader.read).mockResolvedValue({ available: true, reading: { ...unnamed, unnamed: '', names: [] } });
    fireEvent.changeText(words, 'I went to bed early yesterday');
    // Compared as a yes or no: printing a whole element on each try stalls the test.
    await waitFor(() => expect(!!screen.queryByLabelText('Your rating')).toBe(false));

    fireEvent.changeText(words, '');
    fireEvent.press(screen.getByText('Rate'));
    fireEvent.changeText(words, 'So');
    fireEvent.changeText(words, '');
    expect(screen.getByLabelText('Your rating')).toBeTruthy();
  });

  it('offers a rating mid-sentence, and lets the careful read at the pause have the last word', async () => {
    mockParams = { id: B, s: 'write' };
    const reading = { thing: { said: 'Lucali', name: 'Lucali' }, unnamed: '', list: '', names: ['Food'], ask: false, plan: false, people: [] };
    let answer: (reply: { available: true; reading: typeof reading | null }) => void = () => undefined;
    jest.mocked(postReader.read).mockImplementation(({ quick }) => (quick ? Promise.resolve({ available: true as const, reading }) : new Promise((resolve) => { answer = resolve; })));
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s new?'), 'Went to Lucali and th');
    expect(await screen.findByText('Rate it')).toBeTruthy();
    // The word still being typed is left out.
    expect(postReader.read).toHaveBeenCalledWith(expect.objectContaining({ text: 'Went to Lucali and', typing: true, quick: true }));
    await waitFor(() => expect(postReader.read).toHaveBeenCalledWith(expect.objectContaining({ text: 'Went to Lucali and th', typing: false, quick: false })));
    await act(async () => answer({ available: true, reading: null }));
    expect(screen.queryByText('Rate it')).toBeNull();
  });

  it('offers nothing when the AI can’t be reached, and the buttons still work', async () => {
    mockParams = { id: B, s: 'write' };
    jest.mocked(postReader.read).mockRejectedValue(new Error('Network request failed'));
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s new?'), 'We had dinner at din tai fung');
    await waitFor(() => expect(postReader.read).toHaveBeenCalled());
    expect(screen.queryByText('Rate it')).toBeNull();
    fireEvent.press(screen.getByText('Rate'));
    expect(screen.getByLabelText('What are you rating?').props.value).toBe('');
  });

  it('asks everyone, and leaves the rating out when no bubble was tapped', async () => {
    mockParams = { id: B, s: 'write' };
    mockApi.postToFront.mockResolvedValue(POST);
    jest.mocked(postReader.read).mockResolvedValue({ available: true, reading: { thing: { said: 'Lucali', name: 'Lucali' }, unnamed: '', list: '', names: ['Food'], ask: true, plan: false, people: [] } });
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s new?'), 'Is Lucali worth it?');
    fireEvent.press(await screen.findByText('Ask everyone'));
    fireEvent.press(screen.getByText('Rate it'));
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockApi.postToFront).toHaveBeenCalledWith(expect.objectContaining({ ask: true, rec: null })));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('makes a real plan and puts you down as going, even with no place yet', async () => {
    mockParams = { id: B, s: 'write', k: 'plan' };
    mockApi.createEvent.mockResolvedValue({ id: EVENT } as never);
    mockApi.setRsvp.mockResolvedValue({} as never);
    render(<FrontScreen />);
    fireEvent.changeText(await screen.findByLabelText('What’s the plan?'), 'Board games');
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith(EVENT, 'yes'));
    expect(mockApi.createEvent).toHaveBeenCalledWith(expect.objectContaining({ note: 'Board games', place: 'Place to be decided', dates: [expect.any(String)] }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('sends only the photos that didn’t make it when trying again', async () => {
    globalThis.fetch = jest.fn(() => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) })) as never;
    const file = (uri: string): PreparedFile => ({ uri, contentType: 'image/jpeg', byteSize: 1, durationMs: null, width: 1, height: 1 });
    const files = [file('file://a'), file('file://b')];
    mockApi.beginUpload.mockImplementation(({ requestId }) => Promise.resolve({ mediaId: requestId, path: requestId }) as never);
    mockMedia.finishUpload.mockResolvedValue(undefined);
    mockMedia.uploadFile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValue(undefined);
    await expect(uploadAll(B, files)).rejects.toThrow();
    expect(await uploadAll(B, files)).toHaveLength(2);
    expect(mockApi.beginUpload).toHaveBeenCalledTimes(2);
    expect(mockMedia.uploadFile).toHaveBeenCalledTimes(3);
  });

  it('keeps Lore to albums', async () => {
    mockParams = { id: B, s: 'lore' };
    mockApi.getFront.mockResolvedValue(front({ albums: [{ id: EVENT, title: 'Big Sur', at: '2030-01-01T12:00:00Z', canRename: true, photos: [] }], lines: [{ id: POST, text: 'There in five', by: BOB, story: '', at: '2030-01-01T12:00:00Z', canRemove: false }] }));
    render(<FrontScreen />);
    expect(await screen.findByText('Big Sur')).toBeTruthy();
    expect(screen.queryByText(/There in five/)).toBeNull();
    expect(screen.queryByText('Most Quoted')).toBeNull();
    expect(screen.getByText('Start an album')).toBeTruthy();
  });
});

describe('smart posts', () => {
  const type = async (words: string) => fireEvent.changeText(await screen.findByLabelText('What’s new?'), words);

  it('labels a post as you write it, and offers a poll and a plan for a question', async () => {
    mockParams = { id: B, s: 'write' };
    render(<FrontScreen />);
    await type('Who wants to go to the park on Sunday?');
    expect(await screen.findByText('Question')).toBeTruthy();
    expect(screen.getByText('Add a poll')).toBeTruthy();
    expect(screen.getByText('Make it a plan')).toBeTruthy();
  });

  it('starts a poll on its own for a best-of question, and sends its choices', async () => {
    mockParams = { id: B, s: 'write' };
    mockApi.postToFront.mockResolvedValue(POST);
    render(<FrontScreen />);
    await type('Best ramen in the city');
    fireEvent.changeText(await screen.findByLabelText('Choice 1'), 'Ramen Nagi');
    expect(screen.getByRole('button', { name: 'Post' }).props.accessibilityState.disabled).toBe(true);
    fireEvent.changeText(screen.getByLabelText('Choice 2'), ' Ippudo ');
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockApi.postToFront).toHaveBeenCalledWith(expect.objectContaining({ poll: ['Ramen Nagi', 'Ippudo'] })));
  });

  it('opens a poll ready to fill in from the + menu, and keeps the poll out when it is taken away', async () => {
    mockParams = { id: B, s: 'write', k: 'poll' };
    render(<FrontScreen />);
    expect(await screen.findByLabelText('Choice 1')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Take the poll out' }));
    expect(screen.queryByLabelText('Choice 1')).toBeNull();
    await type('Best tacos in town?');
    expect(screen.queryByLabelText('Choice 1')).toBeNull();
  });

  it('offers stickers for a celebration and sends the one picked', async () => {
    mockParams = { id: B, s: 'write' };
    mockApi.postToFront.mockResolvedValue(POST);
    render(<FrontScreen />);
    await type('Happy birthday Bob!');
    fireEvent.press(await screen.findByRole('button', { name: 'Balloons cover' }));
    fireEvent.press(screen.getByText('Post'));
    await waitFor(() => expect(mockApi.postToFront).toHaveBeenCalledWith(expect.objectContaining({ flair: { cover: 'balloons' } })));
  });

  it('votes in a poll right away, and moves your vote', async () => {
    const options = (votes: string[][]) => ({ options: votes.map((v, i) => ({ id: `00000000-0000-4000-8000-00000000c00${i}`, text: ['Ippudo', 'Nagi'][i]!, votes: v })) });
    mockApi.getFront.mockResolvedValue(front({ posts: [tea({ title: 'Best ramen in the city?', poll: options([[BOB], []]) })] }));
    mockApi.voteInPoll.mockResolvedValue(undefined as never);
    render(<FrontScreen />);
    fireEvent.press(await screen.findByText('Nagi'));
    await waitFor(() => expect(mockApi.voteInPoll).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000c001', true));
    await act(async () => undefined);
  });

  it('answers a question with a recommendation that goes on a list', async () => {
    mockParams = { id: B, s: 'post', x: POST };
    mockApi.getFront.mockResolvedValue(front({ posts: [tea({ title: 'What’s the best place to get my nails done?' })] }));
    mockApi.replyWithRec.mockResolvedValue({} as never);
    render(<FrontScreen />);
    fireEvent.press(await screen.findByText('Recommend something'));
    fireEvent.changeText(screen.getByLabelText('What are you recommending?'), 'Lotus Nails');
    for (let n = 0; n < 5; n += 1) fireEvent(screen.getByLabelText('Your rating'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    fireEvent.changeText(screen.getByLabelText('Start a new list'), 'Nails');
    fireEvent.press(screen.getByText('Send recommendation'));
    await waitFor(() => expect(mockApi.replyWithRec).toHaveBeenCalledWith(expect.objectContaining({ postId: POST, rec: { thing: 'Lotus Nails', list: 'Nails', score: 5 } })));
  });
});

describe('sliding and reacting', () => {
  it('slides to the next tab, and a tap goes there too', async () => {
    mockParams = { id: B };
    render(<FrontScreen />);
    await screen.findByText('Nothing yet');
    const width = 750;
    fireEvent.scroll(screen.getByTestId('tabs'), { nativeEvent: { contentOffset: { x: width, y: 0 } } });
    expect(screen.getByRole('tab', { name: 'Lists' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByText('Rate something')).toBeTruthy();
    fireEvent.press(screen.getByRole('tab', { name: 'Lately' }));
    // On its way back it passes the others without lighting them up.
    fireEvent.scroll(screen.getByTestId('tabs'), { nativeEvent: { contentOffset: { x: width, y: 0 } } });
    expect(screen.getByRole('tab', { name: 'Lately' }).props.accessibilityState.selected).toBe(true);
  });

  it('adds to a reaction somebody gave, and takes yours back', async () => {
    mockApi.getFront.mockResolvedValue(front({ posts: [tea({ reacts: { fr: [BOB] } })] }));
    mockApi.setReaction.mockResolvedValue([]);
    render(<FrontScreen />);
    fireEvent.press(await screen.findByRole('button', { name: /, 1$/ }));
    await waitFor(() => expect(mockApi.setReaction).toHaveBeenCalledWith({ postId: POST }, 'fr', true));
    mockApi.getFront.mockResolvedValue(front({ posts: [tea({ reacts: { fr: [BOB, ANA] } })] }));
    render(<FrontScreen />);
    fireEvent.press((await screen.findAllByRole('button', { name: /, 2, you reacted$/ }))[0]!);
    await waitFor(() => expect(mockApi.setReaction).toHaveBeenCalledWith({ postId: POST }, 'fr', false));
  });
});
