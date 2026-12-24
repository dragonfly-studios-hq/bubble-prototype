import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { BubbleError, type Post, type Reply } from '@bubble/shared';

import NewPost from '@/app/(signed-in)/new-post';
import PostThreadScreen from '@/app/(signed-in)/post/[postId]';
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
    setVerdict: jest.fn(),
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
    const activity = { type: 'ate', title: 'Marufuku Ramen', verdict: 'highly_recommend' } as const;
    expect(postSummary(post({ body: 'Hello' }))).toBe('Hello');
    expect(postSummary(post({ kind: 'activity', body: '', activity: { ...activity, verdict: null } }))).toBe('I ate Marufuku Ramen');
    expect(postSummary(post({ kind: 'activity', body: 'Great broth', activity }))).toBe('I ate Marufuku Ramen. Highly recommend. Great broth');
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
    fireEvent.changeText(screen.getByLabelText('Your post'), 'Big day');
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await screen.findByText('Could not reach bubbled.');
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(2));
    const [first, second] = mockApi.createPost.mock.calls.map(([input]) => input);
    expect(second!.requestId).toBe(first!.requestId);
    expect(mockBack).toHaveBeenCalled();

    screen.unmount();
    mockApi.createPost.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    render(<NewPost />);
    fireEvent.changeText(screen.getByLabelText('Your post'), 'Big day');
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await screen.findByText('Could not reach bubbled.');
    fireEvent.changeText(screen.getByLabelText('Your post'), 'Big day!');
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(4));
    expect(mockApi.createPost.mock.calls[3]![0].requestId).not.toBe(mockApi.createPost.mock.calls[2]![0].requestId);
  });

  it('sends the chosen post type and refuses an empty post', async () => {
    mockApi.createPost.mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByText('Use 1–2000 characters for a post.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('radio', { name: 'Major life update' }));
    fireEvent.changeText(screen.getByLabelText('Your post'), 'We moved!');
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalled());
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({ bubbleId: 'b-1', kind: 'major_update', body: 'We moved!' });
  });

  it('shares an activity as just sharing unless a recommendation is chosen', async () => {
    mockApi.createPost.mockResolvedValue(post());
    render(<NewPost />);
    fireEvent.press(screen.getByRole('radio', { name: 'Activity' }));
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByText('Use 1–120 characters for what you did.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Just sharing' }).props.accessibilityState.selected).toBe(true);

    fireEvent.press(screen.getByRole('radio', { name: 'I watched' }));
    fireEvent.changeText(screen.getByLabelText('What did you watch?'), ' Dune 3 ');
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(1));
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({
      kind: 'activity',
      body: '',
      activity: { type: 'watched', title: 'Dune 3', verdict: null },
    });

    // The first post went out, which closes the screen; start another with a recommendation.
    screen.unmount();
    render(<NewPost />);
    fireEvent.press(screen.getByRole('radio', { name: 'Activity' }));
    fireEvent.changeText(screen.getByLabelText('Where did you eat?'), 'Ramen');
    fireEvent.press(screen.getByRole('radio', { name: 'Highly recommend' }));
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledTimes(2));
    expect(mockApi.createPost.mock.calls[1]![0].activity).toMatchObject({ verdict: 'highly_recommend' });
    expect(mockApi.createPost.mock.calls[1]![0].requestId).not.toBe(mockApi.createPost.mock.calls[0]![0].requestId);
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
    expect(screen.queryByRole('button', { name: 'Edit post' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete post' })).toBeNull();
    view.unmount();

    mockRole = 'admin';
    render(<PostThreadScreen />);
    await screen.findByText('Hello');
    expect(screen.queryByRole('button', { name: 'Edit post' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete post' })).toBeTruthy();
  });

  it('reloads after an edit conflict and tells the author', async () => {
    mockApi.getPost
      .mockResolvedValueOnce({ post: post({ authorId: mockUser.id }), replies: [] })
      .mockResolvedValue({ post: post({ authorId: mockUser.id, version: 2, body: 'Hello (changed elsewhere)' }), replies: [] });
    mockApi.editPost.mockRejectedValue(new BubbleError('version_conflict', 'This post was changed by someone else. Reload and try again.'));
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Edit post' }));
    fireEvent.changeText(screen.getByLabelText('Edit your post'), 'My edit');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/changed by someone else/)).toBeTruthy();
    await waitFor(() => expect(mockApi.getPost).toHaveBeenCalledTimes(2));
    expect(mockApi.editPost).toHaveBeenCalledWith('p-1', 'My edit', 1);
    expect(screen.getByLabelText('Edit your post').props.value).toBe('My edit');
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
    const dinner = (verdict: 'mixed' | null, authorId: string) =>
      post({ kind: 'activity', body: '', authorId, activity: { type: 'ate', title: 'Marufuku Ramen', verdict } });
    mockApi.getPost.mockResolvedValue({ post: dinner(null, 'u-other'), replies: [] });
    const view = render(<PostThreadScreen />);
    await screen.findByText('I ate Marufuku Ramen');
    expect(screen.queryByRole('button', { name: 'Add recommendation' })).toBeNull();
    view.unmount();

    mockApi.getPost.mockResolvedValue({ post: dinner(null, mockUser.id), replies: [] });
    mockApi.setVerdict.mockResolvedValue(dinner('mixed', mockUser.id));
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Add recommendation' }));
    fireEvent.press(screen.getByRole('radio', { name: 'Mixed' }));
    await waitFor(() => expect(mockApi.setVerdict).toHaveBeenCalledWith('p-1', 'mixed', 1));
    expect(await screen.findByRole('button', { name: 'Change recommendation' })).toBeTruthy();
    expect(screen.getByText(/Mixed/)).toBeTruthy();
  });

  it('lets an activity comment be emptied but not a plain post', async () => {
    const activityPost = post({ kind: 'activity', body: 'Great', authorId: mockUser.id, activity: { type: 'read', title: 'Dune', verdict: null } });
    mockApi.getPost.mockResolvedValue({ post: activityPost, replies: [] });
    mockApi.editPost.mockResolvedValue({ ...activityPost, body: '' });
    const view = render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Edit post' }));
    fireEvent.changeText(screen.getByLabelText('Edit your post'), '');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockApi.editPost).toHaveBeenCalledWith('p-1', '', 1));
    view.unmount();

    mockApi.editPost.mockClear();
    mockApi.getPost.mockResolvedValue({ post: post({ authorId: mockUser.id }), replies: [] });
    render(<PostThreadScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Edit post' }));
    fireEvent.changeText(screen.getByLabelText('Edit your post'), '  ');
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
