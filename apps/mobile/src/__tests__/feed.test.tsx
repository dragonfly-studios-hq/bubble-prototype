import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';
import { BubbleError, type Post, type Reply } from '@bubble/shared';

import NewPost from '@/app/(signed-in)/new-post';
import PostThreadScreen from '@/app/(signed-in)/post/[postId]';
import { Headline, splitTitle } from '@/feed/Headline';
import { appendPage, canDelete, canEdit, formatWhen, postSummary, refreshWindow, threadReplies } from '@/feed/rules';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  api: {
    createPost: jest.fn(),
    listContacts: jest.fn().mockResolvedValue([]),
    getPost: jest.fn(),
    editPost: jest.fn(),
    deletePost: jest.fn(),
    deleteReply: jest.fn(),
    addReply: jest.fn(),
    setReaction: jest.fn(),
    setRating: jest.fn(),
  },
}));
const mockApi = jest.mocked(api);

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
  useLocalSearchParams: () => ({ bubbleId: 'b-1', postId: 'p-1' }),
  Stack: { Screen: () => null },
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
const mockUser = { id: 'u-me' };
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: mockUser } }) }));
let mockRole: 'admin' | 'member' = 'member';
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: [{ id: 'b-1', name: 'Book Club', role: mockRole }] } }) }));

const post = (overrides: Partial<Post> = {}): Post => ({
  id: 'p-1',
  bubbleId: 'b-1',
  kind: 'update',
  body: 'Hello',
  version: 1,
  authorId: 'u-other',
  authorName: 'Grace',
  createdAt: new Date().toISOString(),
  editedAt: null,
  replyCount: 0,
  reactions: [],
  activity: null,
  attachments: [],
  ...overrides,
});
const reply = (id: string, parentId: string | null, authorId = 'u-other'): Reply => ({
  id,
  postId: 'p-1',
  parentId,
  body: `reply ${id}`,
  authorId,
  authorName: 'Grace',
  createdAt: new Date().toISOString(),
  reactions: [],
});

describe('feed rules', () => {
  it('lets only authors edit, and authors or admins delete', () => {
    expect(canEdit({ authorId: 'a' }, 'a')).toBe(true);
    expect(canEdit({ authorId: 'a' }, 'b')).toBe(false);
    expect(canDelete({ authorId: 'a' }, 'b', true)).toBe(true);
    expect(canDelete({ authorId: 'a' }, 'b', false)).toBe(false);
  });

  it('appends older pages without repeating posts', () => {
    const feed = appendPage({ items: [post({ id: 'a' }), post({ id: 'b' })], cursor: { createdAt: 't', id: 'b' } }, {
      items: [post({ id: 'b' }), post({ id: 'c' })],
      nextCursor: null,
    });
    expect(feed.items.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(feed.cursor).toBeNull();
  });

  it('refreshes the newest posts but keeps pages already scrolled to', () => {
    const cursor = { createdAt: 't', id: 'd' };
    const current = { items: ['a', 'b', 'c', 'd'].map((id) => post({ id })), cursor };
    const fresh = { items: [post({ id: 'n' }), post({ id: 'a', body: 'edited' }), post({ id: 'b' })], nextCursor: { createdAt: 't', id: 'b' } };
    const next = refreshWindow(current, fresh);
    expect(next.items.map((p) => p.id)).toEqual(['n', 'a', 'b', 'c', 'd']);
    expect(next.items[1]!.body).toBe('edited');
    expect(next.cursor).toBe(cursor);
    // When the fresh page reaches the end, or no longer overlaps what was loaded, it is the whole feed.
    expect(refreshWindow(current, { items: [post({ id: 'a' })], nextCursor: null }).items).toHaveLength(1);
    expect(refreshWindow(current, { items: [post({ id: 'x' })], nextCursor: { createdAt: 't', id: 'x' } }).items.map((p) => p.id)).toEqual(['x']);
  });

  it('describes activities for screen readers and leaves plain posts as they were', () => {
    const activity: NonNullable<Post['activity']> = { type: 'ate', title: 'Marufuku Ramen', verdict: 'highly_recommend', rating: 5, links: [] };
    expect(postSummary(post({ body: 'Hello' }))).toBe('Hello');
    expect(postSummary(post({ kind: 'activity', body: '', activity: { ...activity, verdict: null, rating: null } }))).toBe('I ate Marufuku Ramen');
    expect(postSummary(post({ kind: 'activity', body: 'Great broth', activity }))).toBe('I ate Marufuku Ramen. 5 stars, Love it. Great broth');
    // A free-text title is the whole sentence, with no "I did" in front.
    expect(postSummary(post({ kind: 'activity', body: '', activity: { type: 'did', title: 'I ran 10k', verdict: null, rating: null, links: [] } }))).toBe('I ran 10k');
  });

  it('puts each answer under its reply', () => {
    const rows = threadReplies([reply('1', null), reply('2', null), reply('3', '1')]);
    expect(rows.map((r) => [r.reply.id, r.nested])).toEqual([['1', false], ['3', true], ['2', false]]);
  });

  it('describes how long ago something happened', () => {
    const now = Date.parse('2026-12-22T12:00:00Z');
    expect(formatWhen('2026-12-22T11:59:40Z', now)).toBe('Just now');
    expect(formatWhen('2026-12-22T11:15:00Z', now)).toBe('45m ago');
    expect(formatWhen('2026-12-22T09:00:00Z', now)).toBe('3h ago');
    expect(formatWhen('2026-12-20T12:00:00Z', now)).toBe('2d ago');
    expect(formatWhen('nonsense', now)).toBe('');
  });
});

describe('new post', () => {
  beforeEach(() => jest.clearAllMocks());

  it('keeps one request id across a retry, and gets a new one once the text changes', async () => {
    mockApi.createPost.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Big day');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await screen.findByText('Could not reach bubbled.');
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(2));
    const [first, second] = mockApi.createPost.mock.calls.map(([input]) => input);
    expect(second!.requestId).toBe(first!.requestId);
    expect(mockBack).toHaveBeenCalled();

    screen.unmount();
    mockApi.createPost.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Big day');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await screen.findByText('Could not reach bubbled.');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Big day!');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(4));
    expect(mockApi.createPost.mock.calls[3]![0].requestId).not.toBe(mockApi.createPost.mock.calls[2]![0].requestId);
  });

  it('sends every post as an activity with its title, and refuses a post with no title', async () => {
    mockApi.createPost.mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText('Use 1–120 characters for what you did.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), ' I watched Dune 3 ');
    fireEvent.changeText(screen.getByLabelText('More details (optional)'), 'Long, but worth it');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(1));
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({
      bubbleId: 'b-1',
      kind: 'activity',
      body: 'Long, but worth it',
      activity: { type: 'did', title: 'I watched Dune 3' },
    });
  });

  it('sends a question as an ask and never offers a rating for it', async () => {
    mockApi.createPost.mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Which dress looks better, the best one?');
    expect(screen.queryByRole('checkbox', { name: 'Share my recommendation' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(1));
    expect(mockApi.createPost.mock.calls[0]![0].activity).toEqual({ type: 'ask', title: 'Which dress looks better, the best one?', rating: null, links: [], emoji: '❓' });
  });

  it('offers the recommendation tick only when the words recommend something, and starts the stars from them', async () => {
    mockApi.createPost.mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I read Dune');
    expect(screen.queryByRole('checkbox', { name: 'Share my recommendation' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Rating' })).toBeNull();

    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'I read Dune and loved it');
    const tick = screen.getByRole('checkbox', { name: 'Share my recommendation' });
    expect(tick.props.accessibilityState.checked).toBe(false);
    expect(screen.queryByLabelText('Rating')).toBeNull();
    fireEvent.press(tick);
    expect(screen.getByRole('radio', { name: '5 stars, Love it' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByText(/Go\. I’d tell everyone about it\./)).toBeTruthy();

    fireEvent.press(screen.getByRole('radio', { name: '4 stars, Really good' }));
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(1));
    expect(mockApi.createPost.mock.calls[0]![0].activity).toEqual({ type: 'did', title: 'I read Dune and loved it', rating: 4, links: [], emoji: '📖' });
  });

  it('shares no rating unless the tick is chosen', async () => {
    mockApi.createPost.mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'The ramen was terrible');
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(1));
    expect(mockApi.createPost.mock.calls[0]![0].activity).toMatchObject({ rating: null });
  });
});

describe('post thread', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRole = 'member';
  });

  it('shows a removed post as unavailable', async () => {
    mockApi.getPost.mockRejectedValue(new BubbleError('not_found', 'Post not found.'));
    render(<PostThreadScreen />);
    expect(await screen.findByText('This post isn’t available')).toBeTruthy();
  });

  it('offers edit only to the author and delete to admins too', async () => {
    mockApi.getPost.mockResolvedValue({ post: post(), replies: [] });
    const view = render(<PostThreadScreen />);
    await screen.findByText('Hello');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    view.unmount();

    mockRole = 'admin';
    render(<PostThreadScreen />);
    await screen.findByText('Hello');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('reloads after an edit conflict and tells the author', async () => {
    mockApi.getPost
      .mockResolvedValueOnce({ post: post({ authorId: mockUser.id }), replies: [] })
      .mockResolvedValue({ post: post({ authorId: mockUser.id, version: 2, body: 'Hello (changed elsewhere)' }), replies: [] });
    mockApi.editPost.mockRejectedValue(new BubbleError('version_conflict', 'This post was changed by someone else. Reload and try again.'));
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.changeText(screen.getByLabelText('Edit your tea'), 'My edit');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/changed by someone else/)).toBeTruthy();
    await waitFor(() => expect(mockApi.getPost).toHaveBeenCalledTimes(2));
    expect(mockApi.editPost).toHaveBeenCalledWith('p-1', 'My edit', 1);
    expect(screen.getByLabelText('Edit your tea').props.value).toBe('My edit');
  });

  it('offers a private reply to other people’s posts and replies, but not your own', async () => {
    mockApi.getPost.mockResolvedValue({ post: post(), replies: [reply('r-1', null), reply('r-2', null, mockUser.id)] });
    render(<PostThreadScreen />);
    // The post and r-1 are Grace's; r-2 is mine.
    const [onPost, onReply] = await screen.findAllByRole('button', { name: 'Reply privately to Grace' });
    expect(screen.getAllByRole('button', { name: /Reply privately/ })).toHaveLength(2);
    fireEvent.press(onPost!);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/messages/[userId]', params: { userId: 'u-other', postId: 'p-1', about: 'Grace’s post' } });
    fireEvent.press(onReply!);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/messages/[userId]', params: { userId: 'u-other', replyId: 'r-1', about: 'Grace’s reply' } });
  });

  it('does not offer a private reply on your own post', async () => {
    mockApi.getPost.mockResolvedValue({ post: post({ authorId: mockUser.id }), replies: [] });
    render(<PostThreadScreen />);
    await screen.findByText('Hello');
    expect(screen.queryByRole('button', { name: /Reply privately/ })).toBeNull();
  });

  it('sends replies under the chosen reply, with a fresh request id each time', async () => {
    mockApi.getPost.mockResolvedValue({ post: post(), replies: [reply('r-1', null)] });
    mockApi.addReply.mockResolvedValue(reply('r-2', 'r-1', mockUser.id));
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Reply to Grace' }));
    fireEvent.changeText(screen.getByLabelText('Write a reply'), 'Thanks!');
    fireEvent.press(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(mockApi.addReply).toHaveBeenCalledTimes(1));
    expect(mockApi.addReply.mock.calls[0]![0]).toMatchObject({ postId: 'p-1', parentId: 'r-1', body: 'Thanks!' });
    await waitFor(() => expect(screen.getByLabelText('Write a reply').props.value).toBe(''));

    fireEvent.changeText(screen.getByLabelText('Write a reply'), 'And again');
    fireEvent.press(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(mockApi.addReply).toHaveBeenCalledTimes(2));
    expect(mockApi.addReply.mock.calls[1]![0].parentId).toBeNull();
    expect(mockApi.addReply.mock.calls[1]![0].requestId).not.toBe(mockApi.addReply.mock.calls[0]![0].requestId);
  });

  it('lets only the author add, change or clear a recommendation', async () => {
    const dinner = (rating: 3 | null, authorId: string) =>
      post({
        kind: 'activity',
        body: '',
        authorId,
        activity: { type: 'ate', title: 'Marufuku Ramen', verdict: rating ? 'mixed' : null, rating, links: [] },
      });
    mockApi.getPost.mockResolvedValue({ post: dinner(null, 'u-other'), replies: [] });
    const view = render(<PostThreadScreen />);
    await screen.findByText('I ate Marufuku Ramen');
    expect(screen.queryByRole('button', { name: 'Add a rating' })).toBeNull();
    view.unmount();

    mockApi.getPost.mockResolvedValue({ post: dinner(null, mockUser.id), replies: [] });
    mockApi.setRating.mockResolvedValue(dinner(3, mockUser.id));
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Add a rating' }));
    fireEvent.press(screen.getByRole('radio', { name: '3 stars, Decent' }));
    await waitFor(() => expect(mockApi.setRating).toHaveBeenCalledWith('p-1', 3, 1));
    expect(await screen.findByRole('button', { name: 'Change rating' })).toBeTruthy();
    expect(screen.getByText(/★★★☆☆ Decent/)).toBeTruthy();
  });

  it('offers no rating on a question', async () => {
    mockApi.getPost.mockResolvedValue({
      post: post({ kind: 'activity', body: '', authorId: mockUser.id, activity: { type: 'ask', title: 'Which dress?', verdict: null, rating: null, links: [] } }),
      replies: [],
    });
    render(<PostThreadScreen />);
    await screen.findByText('Which dress?');
    expect(screen.queryByRole('button', { name: 'Add a rating' })).toBeNull();
  });

  it('lets an activity comment be emptied but not a plain post', async () => {
    const activityPost = post({ kind: 'activity', body: 'Great', authorId: mockUser.id, activity: { type: 'read', title: 'Dune', verdict: null, rating: null, links: [] } });
    mockApi.getPost.mockResolvedValue({ post: activityPost, replies: [] });
    mockApi.editPost.mockResolvedValue({ ...activityPost, body: '' });
    const view = render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.changeText(screen.getByLabelText('Edit your tea'), '');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockApi.editPost).toHaveBeenCalledWith('p-1', '', 1));
    view.unmount();

    mockApi.editPost.mockClear();
    mockApi.getPost.mockResolvedValue({ post: post({ authorId: mockUser.id }), replies: [] });
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.changeText(screen.getByLabelText('Edit your tea'), '  ');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Use 1–2000 characters for a post.')).toBeTruthy();
    expect(mockApi.editPost).not.toHaveBeenCalled();
  });

  it('confirms before deleting a reply', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    mockApi.getPost.mockResolvedValue({ post: post(), replies: [reply('r-1', null, mockUser.id)] });
    mockApi.deleteReply.mockResolvedValue(undefined);
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Delete reply by Grace' }));
    expect(alert).toHaveBeenCalledWith('Delete this reply?', undefined, expect.any(Array));
    await waitFor(() => expect(mockApi.deleteReply).toHaveBeenCalledWith('r-1'));
  });
});

describe('headline links', () => {
  const dolores = { kind: 'place', text: 'Dolores Park', lat: 37.76, lng: -122.43 } as const;
  const dune = { kind: 'book', text: 'Dune', url: 'https://openlibrary.org/works/OL893415W' } as const;

  it('splits a title around its links, in the order they appear, and skips one whose words are gone', () => {
    expect(splitTitle('I read Dune at Dolores Park', [dolores, dune])).toEqual(['I read ', dune, ' at ', dolores]);
    expect(splitTitle('I ran 10k', [dolores])).toEqual(['I ran 10k']);
  });

  it('opens the book page, and the place in Maps with a pin in front', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
    render(<Headline style={{}} activity={{ type: 'did', title: 'I read Dune at Dolores Park', links: [dune, dolores] }} />);
    fireEvent.press(screen.getByText('Dune'));
    expect(open).toHaveBeenLastCalledWith('https://openlibrary.org/works/OL893415W');
    fireEvent.press(screen.getByText('📍 Dolores Park'));
    expect(open).toHaveBeenLastCalledWith('https://maps.apple.com/?ll=37.76,-122.43&q=Dolores%20Park');
  });

  it('puts the label in front, and shows a tagged person in bold without making it a link', () => {
    const suhana = { kind: 'member', text: '@Suhana Rao', userId: '00000000-0000-4000-8000-000000000001' } as const;
    render(<Headline style={{}} activity={{ type: 'did', title: '@Suhana Rao finished a 10k', links: [suhana], emoji: '🏃' }} />);
    expect(screen.getByText(/^🏃 /)).toBeTruthy();
    const tag = screen.getByText('@Suhana Rao');
    expect(tag.props.accessibilityRole).toBeUndefined();
    expect(tag.props.style).toMatchObject({ fontWeight: '800' });
  });

  it('reads an older activity as before, with its type in front', () => {
    render(<Headline style={{}} activity={{ type: 'ate', title: 'Marufuku Ramen', links: [] }} />);
    expect(screen.getByText('I ate Marufuku Ramen')).toBeTruthy();
  });
});
