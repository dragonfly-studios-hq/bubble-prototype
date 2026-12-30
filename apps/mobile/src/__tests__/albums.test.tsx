import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type Album, type AlbumCard, type AlbumFile, type Bubble } from '@bubble/shared';

import AlbumScreen from '@/app/(signed-in)/album/[eventId]';
import BubbleScreen from '@/app/(signed-in)/feed/[id]';
import { AlbumOffer } from '@/albums/AlbumOffer';
import { albumSlots, cardOf, columnsOf, fillLine, freshAlbum, hasStarted, peopleIn, pileOf, sharedPhotos, waitLine } from '@/albums/rules';
import { shareFile } from '@/albums/save';
import { api, media } from '@/lib/supabase';
import { historyOf } from '@/lore/rules';
import { pickFiles } from '@/media/pick';
import { transferFile } from '@/media/transfer';

jest.mock('@/lib/supabase', () => ({
  api: Object.fromEntries(
    ['getAlbum', 'listAlbums', 'pickPhoto', 'addEventMedia', 'removeEventMedia', 'listSeasons', 'listPastMerges', 'listLore', 'getChat', 'markChatRead', 'markBubbleSeen', 'listBubbleActivity', 'listQuestions', 'getDown'].map((name) => [name, jest.fn()]),
  ),
  media: { signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn(), pickPhoto: jest.fn() }));
jest.mock('@/media/transfer', () => ({ transferFile: jest.fn() }));
jest.mock('@/albums/save', () => ({ shareFile: jest.fn() }));
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: (...args: unknown[]) => mockPush(...args), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
  return { useRouter: () => router, useLocalSearchParams: () => mockParams, useFocusEffect: (callback: () => void) => useEffect(callback, [callback]), Redirect: () => null };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  SafeAreaProvider: jest.requireActual<typeof import('react-native')>('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `id-${++mockIds}` }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/live/LiveProvider', () => ({ useLive: () => undefined }));
const mockAccount = { displayName: 'Ada', bubbles: [] as Bubble[], invitations: [] };
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: mockAccount, refresh: jest.fn() }) }));

const mockApi = jest.mocked(api);
const ME = { userId: 'me', displayName: 'Ada' };
const DEV = { userId: 'dev', displayName: 'Dev' };
const file = (id: string, overrides: Partial<AlbumFile> = {}): AlbumFile => ({ id, path: `b-1/${id}`, contentType: 'image/jpeg', byteSize: 1, durationMs: null, width: 4, height: 3, by: DEV, picks: 0, picked: false, canRemove: false, ...overrides });
const card = (overrides: Partial<AlbumCard> = {}): AlbumCard => ({ eventId: 'e-1', bubbleId: 'b-1', title: 'Karaoke', at: '2030-01-04T20:00:00Z', photos: 2, videos: 0, people: 2, mine: 1, front: [file('p-1'), file('p-2')], ...overrides });
const album = (files: AlbumFile[] = [file('p-1'), file('p-2', { by: ME, canRemove: true })], overrides: Partial<Album> = {}): Album => ({ ...card({ photos: files.length, front: files }), open: true, files, waitingFor: [], ...overrides });
const press = async (name: string | RegExp) => {
  const target = await screen.findByRole('button', { name });
  await act(async () => fireEvent.press(target));
};
const picked = (count: number) => ({ files: Array.from({ length: count }, (_, i) => ({ uri: `file://${i}`, contentType: 'image/jpeg' as const, byteSize: 1, durationMs: null, width: 1, height: 1 })), problems: [] });

beforeEach(() => {
  jest.clearAllMocks();
  mockIds = 0;
  mockParams = { eventId: 'e-1' };
  mockAccount.bubbles = [{
    id: 'b-1', name: 'Supper', description: '', vibe: 'chill', look: { theme: null, nameStyle: 'clean', grain: false, cover: null, photo: null, backdrop: null }, role: 'member', invitations: [], inviteReplies: [], referrals: [], merge: null,
    members: [{ ...ME, role: 'member' }, { ...DEV, role: 'admin' }],
  }];
  jest.mocked(media.signedUrls).mockImplementation(async (paths: string[]) => Object.fromEntries(paths.map((path) => [path, `https://files/${path}`])));
  mockApi.getAlbum.mockResolvedValue(album());
  mockApi.listAlbums.mockResolvedValue([card()]);
  mockApi.listLore.mockResolvedValue({ items: [], nextCursor: null });
  mockApi.listSeasons.mockResolvedValue([]);
  mockApi.listPastMerges.mockResolvedValue([]);
  mockApi.getChat.mockResolvedValue({ messages: [], nextBefore: null, newestSeq: 0, readSeq: 0, unread: 0 });
  mockApi.listBubbleActivity.mockResolvedValue([]);
  mockApi.listQuestions.mockResolvedValue([]);
  mockApi.addEventMedia.mockResolvedValue({} as never);
  let sent = 0;
  jest.mocked(transferFile).mockImplementation(async (_to, _file, _request, before, reserved) => {
    const reservation = before ?? { mediaId: `m-${++sent}`, path: 'x' };
    reserved(reservation);
    return reservation;
  });
});

describe('album rules', () => {
  it('says what is in one', () => {
    expect(fillLine(card({ photos: 12, videos: 2, people: 4 }))).toBe('12 photos and 2 videos from 4 people');
    expect(fillLine(card({ photos: 1, people: 1, mine: 1 }))).toBe('1 photo from you');
    expect(fillLine(card({ photos: 0, people: 0, mine: 0 }))).toBe('No photos yet');
    expect(waitLine([])).toBeNull();
    expect(waitLine(['Dev', 'Zoe'])).toBe('Still waiting on Dev and Zoe.');
    expect(waitLine(['A', 'B', 'C', 'D'])).toBe('Still waiting on 4 people’s photos.');
  });

  it('takes twenty at a time, up to 200', () => {
    expect([albumSlots(0), albumSlots(195), albumSlots(200)]).toEqual([20, 5, 0]);
  });

  it('puts photos before videos on the front', () => {
    const attachments = [{ ...file('v', { contentType: 'video/mp4' }), ownerId: 'me' }, { ...file('p'), ownerId: 'dev' }];
    const made = cardOf({ id: 'e-1', bubbleId: 'b-1', title: 'Karaoke', startsAt: null, createdAt: '2030-01-04T20:00:00Z', attachments }, 'me');
    expect(made).toMatchObject({ photos: 1, videos: 1, people: 2, mine: 1 });
    expect(made.front.map((f) => f.id)).toEqual(['p', 'v']);
  });

  it('shares photos between two columns and lists people once', () => {
    const files = [file('a', { height: 8 }), file('b'), file('c', { by: ME }), file('d')];
    expect(columnsOf(files).map((column) => column.map((f) => f.id))).toEqual([['a', 'd'], ['b', 'c']]);
    expect(peopleIn(files)).toEqual([DEV, ME]);
  });

  it('keeps a pile centered and inside its width, whatever is in it', () => {
    for (const count of [1, 2, 3, 4, 5, 9]) {
      const { spots } = pileOf(count, 348);
      expect(spots).toHaveLength(Math.min(count, 5));
      const left = Math.min(...spots.map((s) => s.left));
      const right = Math.max(...spots.map((s) => s.left + s.size));
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + right).toBeCloseTo(348);
    }
  });

  it('shows the newest photos on the info page, and never videos', () => {
    const photos = sharedPhotos([
      card({ eventId: 'old', at: '2030-01-01T00:00:00Z', front: [file('o-1')] }),
      card({ eventId: 'new', at: '2030-02-01T00:00:00Z', title: 'Picnic', front: [file('n-1', { contentType: 'video/mp4' }), file('n-2'), file('n-3')] }),
    ], 3);
    expect(photos.map((p) => p.path)).toEqual(['b-1/n-2', 'b-1/n-3', 'b-1/o-1']);
    expect(photos[0]).toMatchObject({ eventId: 'new', title: 'Picnic' });
    expect(sharedPhotos([card({ front: [] })])).toEqual([]);
  });

  it('keeps old empty albums out of the history', () => {
    const rows = historyOf([], [], true, [], [card({ eventId: 'new', front: [], at: '2030-02-02T00:00:00Z' }), card({ eventId: 'empty', front: [] }), card({ eventId: 'full' })]);
    expect(rows.map((row) => row.key)).toEqual(['album-new', 'album-full']);
  });
});

describe('albums in Lore', () => {
  it('lists every night and opens one', async () => {
    mockParams = { id: 'b-1', tab: 'albums' };
    await render(<BubbleScreen />);
    await press(/^Karaoke.*2 photos from 2 people\. Open the album$/);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/album/[eventId]', params: { eventId: 'e-1' } });
  });
});

describe('getting photos into an album', () => {
  it('goes straight to choosing them from the list of albums', async () => {
    mockParams = { id: 'b-1', tab: 'albums' };
    mockApi.listAlbums.mockResolvedValue([card(), card({ eventId: 'e-2', title: 'Picnic', photos: 0, people: 0, mine: 0, front: [] })]);
    await render(<BubbleScreen />);
    await press('Add photos to Karaoke');
    await press(/^Picnic.*Add some$/);
    expect(mockPush.mock.calls.map(([to]) => to.params)).toEqual([{ eventId: 'e-1', add: '1' }, { eventId: 'e-2', add: '1' }]);
  });

  it('opens the picker once when asked to', async () => {
    mockParams = { eventId: 'e-1', add: '1' };
    jest.mocked(pickFiles).mockResolvedValue(picked(1));
    await render(<AlbumScreen />);
    await waitFor(() => expect(mockApi.addEventMedia).toHaveBeenCalledTimes(1));
    expect(pickFiles).toHaveBeenCalledTimes(1);
  });

  it('knows which plan the photos are probably from', () => {
    const now = Date.parse('2030-01-06T12:00:00Z');
    expect(freshAlbum([card({ eventId: 'next', at: '2030-01-07T00:00:00Z' }), card()], now)?.eventId).toBe('e-1');
    expect(freshAlbum([card({ at: '2029-12-20T00:00:00Z' })], now)).toBeNull();
    expect([hasStarted({ status: 'confirmed', startsAt: '2030-01-06T11:00:00Z' }, now), hasStarted({ status: 'cancelled', startsAt: '2030-01-06T11:00:00Z' }, now), hasStarted({ status: 'confirmed', startsAt: '2030-01-06T13:00:00Z' }, now)]).toEqual([true, false, false]);
  });

  it('moves photos meant for the chat into the album', async () => {
    const clear = jest.fn();
    mockApi.listAlbums.mockResolvedValue([card({ at: new Date(Date.now() - 3600_000).toISOString() })]);
    const { rerender } = await render(<AlbumOffer bubbleId="b-1" draft={{ mediaIds: [], ready: false, clear }} />);
    expect(await screen.findByRole('button', { name: 'Put them in the Karaoke album' })).toBeDisabled();
    await rerender(<AlbumOffer bubbleId="b-1" draft={{ mediaIds: ['m-1'], ready: true, clear }} />);
    await press('Put them in the Karaoke album');
    expect(mockApi.addEventMedia).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e-1', mediaIds: ['m-1'] }));
    expect(clear).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/album/[eventId]', params: { eventId: 'e-1' } });
  });
});

describe('an album', () => {
  it('adds what you choose in one go', async () => {
    jest.mocked(pickFiles).mockResolvedValue(picked(5));
    await render(<AlbumScreen />);
    await press('Add photos and videos');
    expect(pickFiles).toHaveBeenCalledWith(20);
    await waitFor(() => expect(mockApi.addEventMedia).toHaveBeenCalledTimes(1));
    expect(mockApi.addEventMedia.mock.calls[0]![0]).toMatchObject({ eventId: 'e-1', mediaIds: ['m-1', 'm-2', 'm-3', 'm-4', 'm-5'] });
    expect(await screen.findByRole('button', { name: 'Add photos and videos' })).toBeTruthy();
  });

  it('keeps the ones that failed and sends only those again', async () => {
    jest.mocked(pickFiles).mockResolvedValue(picked(2));
    jest.mocked(transferFile).mockRejectedValueOnce(new BubbleError('network', 'You’re offline.'));
    await render(<AlbumScreen />);
    await press('Add photos and videos');
    expect(await screen.findByText('You’re offline.')).toBeTruthy();
    expect(mockApi.addEventMedia.mock.calls[0]![0].mediaIds).toHaveLength(1);
    await press('Try the last 1 again');
    await waitFor(() => expect(mockApi.addEventMedia).toHaveBeenCalledTimes(2));
    expect(transferFile).toHaveBeenCalledTimes(3);
    expect(await screen.findByRole('button', { name: 'Add photos and videos' })).toBeTruthy();
  });

  it('does not send files twice when only the last step failed', async () => {
    jest.mocked(pickFiles).mockResolvedValue(picked(2));
    mockApi.addEventMedia.mockRejectedValueOnce(new BubbleError('network', 'You’re offline.'));
    await render(<AlbumScreen />);
    await press('Add photos and videos');
    await press('Try the last 2 again');
    await waitFor(() => expect(mockApi.addEventMedia).toHaveBeenCalledTimes(2));
    expect(transferFile).toHaveBeenCalledTimes(2);
    const [first, second] = mockApi.addEventMedia.mock.calls;
    expect(second![0].requestId).toBe(first![0].requestId);
  });

  it('lets you choose the photo of the night, save it, and look at one person’s', async () => {
    mockApi.pickPhoto.mockResolvedValue(album([file('p-1', { picks: 1, picked: true }), file('p-2', { by: ME })]));
    jest.mocked(shareFile).mockResolvedValue(undefined);
    await render(<AlbumScreen />);
    await press('Photo from Dev. Open');
    await press('Make it your photo of the night');
    expect(mockApi.pickPhoto).toHaveBeenCalledWith('p-1', true);
    expect(await screen.findByRole('button', { name: 'Your photo of the night. Take it back' })).toBeTruthy();
    await press('Save or share');
    expect(shareFile).toHaveBeenCalledWith(expect.objectContaining({ id: 'p-1' }));
    await act(async () => fireEvent.press(screen.getAllByRole('button', { name: 'Close' }).at(-1)!));
    await act(async () => fireEvent.press(screen.getByRole('radio', { name: 'You' })));
    expect(screen.queryByRole('button', { name: /^Photo from Dev/ })).toBeNull();
  });

  it('offers removing your own and reporting others’', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_, done) => done(0));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    mockApi.removeEventMedia.mockResolvedValue({} as never);
    await render(<AlbumScreen />);
    await press('Photo from Ada. Open');
    await press('More');
    expect(sheet.mock.calls[0]![0].options).toEqual(['Remove', 'Cancel']);
    await waitFor(() => expect(mockApi.removeEventMedia).toHaveBeenCalledWith('p-2'));
    await press('Photo from Dev. Open');
    await press('More');
    expect(sheet.mock.calls[1]![0].options).toEqual(['Report', 'Cancel']);
    alert.mockRestore();
    sheet.mockRestore();
  });

  it('says so before the night, and when there is nothing yet', async () => {
    mockApi.getAlbum.mockResolvedValue(album([], { open: false }));
    await render(<AlbumScreen />);
    expect(await screen.findByText('This opens when the night starts.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add photos and videos' })).toBeNull();
  });
});
