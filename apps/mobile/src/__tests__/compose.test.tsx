import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type Post } from '@bubble/shared';

import NewPost from '@/app/(signed-in)/new-post';
import { MAX_DESTINATIONS, selectablePeople, summarize, withToggled, type Destination } from '@/compose/rules';
import { api, media } from '@/lib/supabase';
import { pickFiles } from '@/media/pick';

jest.mock('@/lib/supabase', () => ({
  api: { createPost: jest.fn(), sendDm: jest.fn(), listContacts: jest.fn(), beginUpload: jest.fn(), beginDmUpload: jest.fn() },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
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
const mockPick = jest.mocked(pickFiles);

const place = (name: string, n = 1): Destination => ({ key: `bubble:${name}${n}`, kind: 'bubble', id: `${name}${n}`, name });
const contact = (userId: string, displayName: string, blockedByMe = false) => ({ userId, displayName, bubbles: ['Book Club'], blockedByMe });
const photo = { uri: 'file:///a.jpg', contentType: 'image/jpeg' as const, byteSize: 1000, durationMs: null, width: 10, height: 10 };

describe('compose rules', () => {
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
    fireEvent.changeText(screen.getByLabelText('Your tea'), 'Hello');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText('Choose who hears it.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();
  });

  it('posts one copy to each bubble, tied together, with a request id each', async () => {
    render(<NewPost />);
    tick('Post to Book Club');
    tick('Post to Hiking');
    expect(screen.getByText('Book Club and Hiking')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Your tea'), 'Trail day');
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
    fireEvent.changeText(screen.getByLabelText('Your tea'), 'Just here');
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
    fireEvent.changeText(screen.getByLabelText('Your tea'), 'Look at this');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.beginUpload).toHaveBeenCalledTimes(1);
    expect(mockApi.beginDmUpload).toHaveBeenCalledWith(expect.objectContaining({ recipientId: 'u-mary' }));
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({ bubbleId: 'b-1', mediaIds: ['m-b-1'], crosspostId: null });
    expect(mockApi.sendDm).toHaveBeenCalledWith(expect.objectContaining({ recipientId: 'u-mary', body: 'Look at this', mediaIds: ['m-u-mary'] }));
  });

  it('keeps post types and people apart, since a message is plain text', async () => {
    render(<NewPost />);
    await screen.findByRole('checkbox', { name: 'Message Mary' });
    fireEvent.press(screen.getByRole('radio', { name: 'Did a thing' }));
    expect(screen.getByRole('checkbox', { name: 'Message Mary' }).props.accessibilityState.disabled).toBe(true);
    fireEvent.press(screen.getByRole('radio', { name: 'Tea' }));
    tick('Message Mary');
    expect(screen.getByRole('radio', { name: 'Did a thing' }).props.accessibilityState.disabled).toBe(true);
  });

  it('keeps what went out, retries only what did not, and then closes', async () => {
    mockApi.createPost
      .mockResolvedValueOnce({} as Post)
      .mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'))
      .mockResolvedValue({} as Post);
    render(<NewPost />);
    tick('Post to Book Club');
    tick('Post to Hiking');
    fireEvent.changeText(screen.getByLabelText('Your tea'), 'Trail day');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText('Hiking: Could not reach bubbled.')).toBeTruthy();
    expect(screen.getByText('Spilled to Book Club.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    // What already went out is frozen, so both places keep the same words.
    expect(screen.getByLabelText('Your tea').props.editable).toBe(false);

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const calls = mockApi.createPost.mock.calls.map(([input]) => input);
    expect(calls.map((c) => c.bubbleId)).toEqual(['b-1', 'b-2', 'b-2']);
    expect(calls[2]!.requestId).toBe(calls[1]!.requestId);
    expect(calls[2]!.crosspostId).toBe(calls[0]!.crosspostId);
  });
});
