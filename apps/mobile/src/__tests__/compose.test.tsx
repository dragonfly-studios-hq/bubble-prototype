import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type Post } from '@bubble/shared';

import NewPost from '@/app/(signed-in)/new-post';
import { MAX_DESTINATIONS, selectablePeople, summarize, withToggled, type Destination } from '@/compose/rules';
import { ratingCue, titleType } from '@/compose/title';
import { applySuggestion, findTrigger } from '@/compose/typeahead';
import { api, books, media, places } from '@/lib/supabase';
import { pickFiles, takePhoto } from '@/media/pick';

jest.mock('@/lib/supabase', () => ({
  api: { createPost: jest.fn(), sendDm: jest.fn(), listContacts: jest.fn(), beginUpload: jest.fn(), beginDmUpload: jest.fn() },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn() },
  books: { searchBooks: jest.fn() },
  places: { searchPlaces: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn(), takePhoto: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }), useLocalSearchParams: () => ({}) }));
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({
    account: {
      bubbles: [
        { id: 'b-1', name: 'Book Club', role: 'member' },
        { id: 'b-2', name: 'Hiking', role: 'member' },
      ],
    },
  }),
}));
const mockBack = jest.fn();
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));

const mockApi = jest.mocked(api);
const mockMedia = jest.mocked(media);
const mockBooks = jest.mocked(books);
const mockPlaces = jest.mocked(places);
const mockPick = jest.mocked(pickFiles);
const mockTake = jest.mocked(takePhoto);

const place = (name: string, n = 1): Destination => ({ key: `bubble:${name}${n}`, kind: 'bubble', id: `${name}${n}`, name });
const contact = (userId: string, displayName: string, blockedByMe = false) => ({ userId, displayName, bubbles: ['Book Club'], blockedByMe });
const photo = { uri: 'file:///a.jpg', contentType: 'image/jpeg' as const, byteSize: 1000, durationMs: null, width: 10, height: 10 };

describe('compose rules', () => {
  it('tells something you did from a question or a request for advice', () => {
    expect(titleType('I ran 10k on Sunday')).toBe('did');
    expect(titleType('Which dress looks better?')).toBe('ask');
    expect(titleType('I am looking for recommendations for a microwave')).toBe('ask');
    expect(titleType('Anyone know a good plumber')).toBe('ask');
    expect(titleType('I finished reading Dune')).toBe('did');
    expect(titleType('  ')).toBe('did');
  });

  it('reads how someone felt from their words', () => {
    expect(ratingCue('I read Dune and loved it')).toBe(5);
    expect(ratingCue('Highly recommend the ramen')).toBe(5);
    expect(ratingCue('The service was terrible')).toBe(1);
    expect(ratingCue('Would not recommend')).toBe(1);
    expect(ratingCue('It was okay')).toBe(3);
    expect(ratingCue('Not bad at all')).toBe(3);
    expect(ratingCue('Loved the food, awful service')).toBe(3);
    expect(ratingCue('I read a book on Sunday')).toBeNull();
  });

  it('finishes a verb after a lead-in, in the form the sentence needs', () => {
    const options = (title: string) => {
      const trigger = findTrigger(title, []);
      return trigger?.kind === 'verb' ? trigger.options : null;
    };
    expect(options('I am re')).toEqual(['reading']);
    expect(options('I re')).toEqual(['read']);
    expect(options('I have ea')).toEqual(['eaten']);
    expect(options('I’m wa')).toEqual(['watching', 'walking']);
    expect(options('I finally ra')).toEqual(['ran']);
    expect(options('The re')).toBeNull();
    expect(options('I am r')).toBeNull();
    expect(options('I am reading ')).toBeNull();
  });

  it('finds a book or a place being typed, and leaves everything else alone', () => {
    expect(findTrigger('I am reading Kit', [])).toMatchObject({ kind: 'book', query: 'Kit' });
    expect(findTrigger('I went to the par', [])).toMatchObject({ kind: 'place', query: 'par', start: 10 });
    expect(findTrigger('I ate at Blue Bottle on Sunday', [])).toMatchObject({ kind: 'place', query: 'Blue Bottle' });
    expect(findTrigger('I read Dune at Dolores Park', [])).toMatchObject({ kind: 'place', query: 'Dolores Park' });
    expect(findTrigger('I ran in March', [])).toBeNull();
    expect(findTrigger('I ran in the morning', [])).toBeNull();
    expect(findTrigger('I read Dune ', [])).toBeNull();
    const links = [1, 2, 3].map((n) => ({ kind: 'place' as const, text: `Spot ${n}`, lat: 1, lng: 1 }));
    expect(findTrigger('I read Dune', links)).toBeNull();
  });

  it('puts a pick in the title and keeps the rest of the sentence', () => {
    const park = { key: 'p', label: 'Dolores Park', text: 'Dolores Park', link: { kind: 'place' as const, text: 'Dolores Park', lat: 1, lng: 2 } };
    const where = findTrigger('I went to the par', [])!;
    expect(applySuggestion('I went to the par', where, park, [])).toEqual({ title: 'I went to Dolores Park', links: [park.link] });

    const dune = { key: 'd', label: 'Dune', text: 'Dune', link: { kind: 'book' as const, text: 'Dune', url: 'https://openlibrary.org/works/OL893415W' } };
    const sentence = 'I read Dune and loved it';
    const result = applySuggestion(sentence, findTrigger(sentence, [])!, dune, []);
    expect(result).toEqual({ title: sentence, links: [dune.link] });
    // A linked name is not offered again.
    expect(findTrigger(sentence, result.links)).toBeNull();
  });

  it('names the chosen places', () => {
    expect(summarize([])).toBe('Choose who hears it');
    expect(summarize([place('Book Club')])).toBe('Book Club');
    expect(summarize([place('Book Club'), place('Hiking')])).toBe('Book Club and Hiking');
    expect(summarize([place('A'), place('B'), place('C')])).toBe('A, B and C');
    expect(summarize([place('A'), place('B'), place('C'), place('D'), place('E')])).toBe('A, B and 3 more');
  });

  it('toggles a place and stops at the limit', () => {
    const one = place('A');
    expect(withToggled([], one)).toEqual([one]);
    expect(withToggled([one], one)).toEqual([]);
    const full = Array.from({ length: MAX_DESTINATIONS }, (_, i) => place('P', i));
    expect(withToggled(full, place('Extra'))).toBe(full);
  });

  it('offers people you have not blocked, filtered by name or bubble', () => {
    const people = [contact('u-1', 'Mary'), contact('u-2', 'Cara', true), contact('u-3', 'Dan')];
    expect(selectablePeople(people, '').map((c) => c.displayName)).toEqual(['Mary', 'Dan']);
    expect(selectablePeople(people, 'mar').map((c) => c.displayName)).toEqual(['Mary']);
    expect(selectablePeople(people, 'book').map((c) => c.displayName)).toEqual(['Mary', 'Dan']);
  });
});

describe('composing to several places', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIds = 0;
    jest.spyOn(global, 'fetch').mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) } as Response);
    mockApi.listContacts.mockResolvedValue([contact('u-mary', 'Mary'), contact('u-cara', 'Cara', true)]);
    mockApi.createPost.mockResolvedValue({} as Post);
    mockApi.sendDm.mockResolvedValue({} as never);
    mockApi.beginUpload.mockImplementation(async (input) => ({ mediaId: `m-${input.bubbleId}`, path: `${input.bubbleId}/m` }));
    mockApi.beginDmUpload.mockImplementation(async (input) => ({ mediaId: `m-${input.recipientId}`, path: `direct/m` }));
    mockMedia.uploadFile.mockResolvedValue(undefined);
    mockMedia.finishUpload.mockResolvedValue(undefined);
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
  });

  const tick = (name: string) => fireEvent.press(screen.getByRole('checkbox', { name }));

  it('starts with nothing chosen, and will not post until a place is', async () => {
    render(<NewPost />);
    expect(screen.getByText('Choose who hears it')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Hello');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText('Choose who hears it.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();
  });

  it('posts one copy to each bubble, tied together, with a request id each', async () => {
    render(<NewPost />);
    tick('Post to Book Club');
    tick('Post to Hiking');
    expect(screen.getByText('Book Club and Hiking')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Trail day');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const [a, b] = mockApi.createPost.mock.calls.map(([input]) => input);
    expect([a!.bubbleId, b!.bubbleId]).toEqual(['b-1', 'b-2']);
    expect(a!.crosspostId).toBeTruthy();
    expect(a!.crosspostId).toBe(b!.crosspostId);
    expect(a!.requestId).not.toBe(b!.requestId);
  });

  it('does not tie a post to anything when it goes to one bubble', async () => {
    render(<NewPost />);
    tick('Post to Hiking');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Just here');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.createPost.mock.calls[0]![0].crosspostId).toBeNull();
  });

  it('uploads each file once for every place, and sends a person a message', async () => {
    render(<NewPost />);
    tick('Post to Book Club');
    await screen.findByRole('checkbox', { name: 'Message Mary' });
    expect(screen.queryByRole('checkbox', { name: 'Message Cara' })).toBeNull();
    tick('Message Mary');
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    await screen.findByLabelText('photo 1, ready');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Look at this');
    fireEvent.changeText(screen.getByLabelText('More details (optional)'), 'It was huge');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.beginUpload).toHaveBeenCalledTimes(1);
    expect(mockApi.beginDmUpload).toHaveBeenCalledWith(expect.objectContaining({ recipientId: 'u-mary' }));
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({ bubbleId: 'b-1', body: 'It was huge', mediaIds: ['m-b-1'], crosspostId: null });
    // A message has no title field, so the title leads its text.
    expect(mockApi.sendDm).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: 'u-mary', body: 'Look at this\n\nIt was huge', mediaIds: ['m-u-mary'] }),
    );
  });

  it('takes a photo with the camera and adds it to the post', async () => {
    mockTake.mockResolvedValue({ files: [photo], problems: [] });
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Take a photo' }));
    await screen.findByLabelText('photo 1, ready');
    expect(mockTake).toHaveBeenCalled();
  });

  it('says so when the camera cannot be opened', async () => {
    mockTake.mockRejectedValue(new Error('Camera access was not granted.'));
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Take a photo' }));
    expect(await screen.findByText(/couldn’t open the camera/)).toBeTruthy();
  });

  it('suggests a verb as the title is typed', async () => {
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I am re');
    fireEvent.press(await screen.findByRole('button', { name: 'reading' }));
    expect(screen.getByLabelText('What’s the tea?').props.value).toBe('I am reading ');
  });

  it('links a book picked from the suggestions, and sends the link', async () => {
    mockBooks.searchBooks.mockResolvedValue([
      { title: 'The Kite Runner', author: 'Khaled Hosseini', url: 'https://openlibrary.org/works/OL3140822W' },
    ]);
    render(<NewPost />);
    tick('Post to Book Club');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I am reading Kite');
    fireEvent.press(await screen.findByRole('button', { name: 'The Kite Runner, Khaled Hosseini' }, { timeout: 3000 }));
    expect(mockBooks.searchBooks).toHaveBeenCalledWith('Kite');
    expect(screen.getByLabelText('What’s the tea?').props.value).toBe('I am reading The Kite Runner');
    expect(screen.getByRole('button', { name: 'Remove link from The Kite Runner' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.createPost.mock.calls[0]![0].activity?.links).toEqual([
      { kind: 'book', text: 'The Kite Runner', url: 'https://openlibrary.org/works/OL3140822W' },
    ]);
  });

  it('links a place, and lets the member take a link off', async () => {
    mockPlaces.searchPlaces.mockResolvedValue([
      { name: 'Dolores Park', address: 'Mission, San Francisco', label: 'Dolores Park, Mission, San Francisco', lat: 37.76, lng: -122.43 },
    ]);
    render(<NewPost />);
    tick('Post to Book Club');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I went to the dolo');
    fireEvent.press(await screen.findByRole('button', { name: 'Dolores Park, Mission, San Francisco' }, { timeout: 3000 }));
    expect(screen.getByLabelText('What’s the tea?').props.value).toBe('I went to Dolores Park');

    fireEvent.press(screen.getByRole('button', { name: 'Remove link from Dolores Park' }));
    expect(screen.queryByRole('button', { name: 'Remove link from Dolores Park' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.createPost.mock.calls[0]![0].activity?.links).toEqual([]);
  });

  it('drops a link when its words are edited out of the title', async () => {
    mockPlaces.searchPlaces.mockResolvedValue([{ name: 'Dolores Park', address: '', label: 'Dolores Park', lat: 1, lng: 2 }]);
    render(<NewPost />);
    tick('Post to Book Club');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I went to the dolo');
    fireEvent.press(await screen.findByRole('button', { name: 'Dolores Park' }, { timeout: 3000 }));
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I went to the park');
    expect(screen.queryByRole('button', { name: 'Remove link from Dolores Park' })).toBeNull();
  });

  it('hides loose matches that do not contain what was typed', async () => {
    mockPlaces.searchPlaces.mockResolvedValue([
      { name: 'Calle Dolores', address: 'Bollullos', label: 'Calle Dolores, Bollullos', lat: 1, lng: 2 },
      { name: 'Dolores Park', address: 'Mission', label: 'Dolores Park, Mission', lat: 3, lng: 4 },
    ]);
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I went to Dolores Park');
    expect(await screen.findByRole('button', { name: 'Dolores Park, Mission' }, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Calle Dolores/ })).toBeNull();
  });

  it('shows nothing when a lookup fails', async () => {
    mockBooks.searchBooks.mockRejectedValue(new BubbleError('network', 'Could not reach bubbled.'));
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I am reading Kite');
    await waitFor(() => expect(mockBooks.searchBooks).toHaveBeenCalled(), { timeout: 3000 });
    expect(screen.queryByLabelText('Suggestions')).toBeNull();
  });

  it('does not offer a rating when the post only goes to a person', async () => {
    render(<NewPost />);
    await screen.findByRole('checkbox', { name: 'Message Mary' });
    tick('Message Mary');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I loved the ramen');
    expect(screen.queryByRole('checkbox', { name: 'Share my recommendation' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(mockApi.sendDm).toHaveBeenCalledWith(expect.objectContaining({ body: 'I loved the ramen' })));
    expect(mockApi.createPost).not.toHaveBeenCalled();
  });

  it('keeps what went out, retries only what did not, and then closes', async () => {
    mockApi.createPost
      .mockResolvedValueOnce({} as Post)
      .mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'))
      .mockResolvedValue({} as Post);
    render(<NewPost />);
    tick('Post to Book Club');
    tick('Post to Hiking');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Trail day');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText('Hiking: Could not reach bubbled.')).toBeTruthy();
    expect(screen.getByText('Spilled to Book Club.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    // What already went out is frozen, so both places keep the same words.
    expect(screen.getByLabelText('What’s the tea?').props.editable).toBe(false);

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const calls = mockApi.createPost.mock.calls.map(([input]) => input);
    expect(calls.map((c) => c.bubbleId)).toEqual(['b-1', 'b-2', 'b-2']);
    expect(calls[2]!.requestId).toBe(calls[1]!.requestId);
    expect(calls[2]!.crosspostId).toBe(calls[0]!.crosspostId);
  });
});
