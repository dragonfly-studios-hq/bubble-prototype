import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type Bubble, type Contact, type DmConversation, type DmMessage, type DmThread, type SentDm } from '@bubble/shared';

import { PeopleStrip } from '@/bubbles/PeopleStrip';
import Conversation from '@/app/(signed-in)/messages/[userId]';
import NewMessage from '@/app/(signed-in)/messages/new';
import Inbox from '@/app/(signed-in)/(tabs)/inbox';
import { api, media } from '@/lib/supabase';
import { pickFiles } from '@/media/pick';
import {
  badgeText,
  initialOf,
  contactDetail,
  filterContacts,
  sendBlockReason,
  sourceQuote,
  threadPreviewLine,
  withNewest,
  withOlder,
  withRefreshed,
} from '@/messages/rules';

jest.mock('@/lib/supabase', () => ({
  agent: { isOn: async () => false },
  api: {
    getDm: jest.fn(),
    sendDm: jest.fn(),
    markRead: jest.fn(),
    setBlock: jest.fn(),
    removeConnection: jest.fn(),
    listContacts: jest.fn(),
    beginDmUpload: jest.fn(),
    listDms: jest.fn(),
  },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
let mockParams: Record<string, string> = { userId: 'u-cara' };
const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), replace: mockReplace, push: mockPush }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (callback: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(callback, [callback]),
  // The header button is rendered so the options menu can be opened.
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => options?.headerRight?.() ?? null },
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));

const mockApi = jest.mocked(api);
const mockMedia = jest.mocked(media);
const mockPick = jest.mocked(pickFiles);

const THREAD = '00000000-0000-4000-8000-00000000d001';
const thread = (overrides: Partial<DmThread> = {}): DmThread => ({
  id: THREAD,
  other: { userId: 'u-cara', displayName: 'Cara' },
  lastSeq: 2,
  readSeq: 2,
  unread: 0,
  lastMessageAt: '2030-01-02T00:00:00Z',
  canSend: true,
  blockedByMe: false,
  introduced: false,
  introduction: null,
  lastMessage: { senderId: 'u-cara', body: 'See you at six', attachmentCount: 0, createdAt: '2030-01-02T00:00:00Z' },
  ...overrides,
});
const message = (seq: number, body: string, overrides: Partial<DmMessage> = {}): DmMessage => ({
  id: `00000000-0000-4000-8000-00000000f${String(seq).padStart(3, '0')}`,
  threadId: THREAD,
  seq,
  senderId: seq % 2 ? 'u-cara' : 'u-me',
  senderName: seq % 2 ? 'Cara' : 'Ada',
  body,
  createdAt: '2030-01-02T00:00:00Z',
  source: null,
  attachments: [],
  ...overrides,
});
const convo = (overrides: Partial<DmConversation> = {}): DmConversation => ({
  thread: thread(),
  messages: [message(2, 'Sounds good'), message(1, 'Dinner?')],
  nextBefore: null,
  ...overrides,
});

beforeEach(() => {
  jest.resetAllMocks();
  mockParams = { userId: 'u-cara' };
  mockApi.markRead.mockResolvedValue({ thread: thread(), unreadTotal: 0 });
});

describe('message rules', () => {
  it('summarises the last message, with what a file-only message carried', () => {
    expect(threadPreviewLine(thread())).toBe('See you at six');
    expect(threadPreviewLine(thread({ lastMessage: { senderId: 'u-me', body: ' Hi\n there ', attachmentCount: 0, createdAt: '' } }))).toBe('You: Hi there');
    expect(threadPreviewLine(thread({ lastMessage: { senderId: 'u-cara', body: '', attachmentCount: 1, createdAt: '' } }))).toBe('Sent a file');
    expect(threadPreviewLine(thread({ lastMessage: { senderId: 'u-cara', body: '', attachmentCount: 3, createdAt: '' } }))).toBe('Sent 3 files');
    expect(threadPreviewLine(thread({ lastMessage: null }))).toBe('No messages yet');
    expect(threadPreviewLine(thread({ lastMessage: { senderId: 'u-cara', body: 'x'.repeat(200), attachmentCount: 0, createdAt: '' } })).length).toBe(90);
  });

  it('caps the unread badge', () => {
    expect([badgeText(3), badgeText(99), badgeText(100)]).toEqual(['3', '99', '99+']);
  });

  it('explains a closed conversation without saying who closed it', () => {
    expect(sendBlockReason(thread())).toBeNull();
    expect(sendBlockReason(thread({ canSend: false, blockedByMe: true }))).toMatch(/You blocked Cara/);
    const other = sendBlockReason(thread({ canSend: false }));
    expect(other).toMatch(/can’t send messages to this person/);
    expect(other).not.toMatch(/block/i);
  });

  it('quotes what a private reply answers, or says it is gone', () => {
    const live = { kind: 'post', available: true, postId: 'p', replyId: null, bubbleId: 'b', bubbleName: 'Book club', authorName: 'Cara', excerpt: 'Tacos?' } as const;
    expect(sourceQuote(live)).toEqual({ heading: 'Replying to Cara’s post in Book club', excerpt: 'Tacos?' });
    expect(sourceQuote({ ...live, kind: 'reply' })?.heading).toBe('Replying to Cara’s reply in Book club');
    expect(sourceQuote({ kind: 'reply', available: false })).toEqual({ heading: 'Replying to a reply that’s no longer available', excerpt: null });
    expect(sourceQuote(null)).toBeNull();
  });

  it('merges pages without repeating a message', () => {
    const [m3, m2, m1] = [message(3, 'c'), message(2, 'b'), message(1, 'a')];
    expect(withNewest([m2, m1], m3).map((m) => m.seq)).toEqual([3, 2, 1]);
    expect(withNewest([m3, m2], m3)).toHaveLength(2);
    expect(withOlder([m3, m2], [m2, m1]).map((m) => m.seq)).toEqual([3, 2, 1]);
    expect(withRefreshed([m2, m1], [m3, m2]).map((m) => m.seq)).toEqual([3, 2, 1]);
  });

  it('finds people by name or by a shared bubble', () => {
    const people: Contact[] = [
      { userId: '1', displayName: 'Cara', bubbles: ['Book club'], blockedByMe: false },
      { userId: '2', displayName: 'Dan', bubbles: ['Hiking'], blockedByMe: false },
    ];
    expect(filterContacts(people, '  ca ').map((p) => p.userId)).toEqual(['1']);
    expect(filterContacts(people, 'hik').map((p) => p.userId)).toEqual(['2']);
    expect(filterContacts(people, '')).toBe(people);
  });

  it('describes a contact by shared bubbles, or as introduced when there are none', () => {
    expect(contactDetail({ userId: '1', displayName: 'Cara', bubbles: ['Book club', 'Hiking'], blockedByMe: false })).toBe('Book club · Hiking');
    expect(contactDetail({ userId: '2', displayName: 'Fay', bubbles: [], blockedByMe: false })).toBe('Introduced');
  });
});

describe('inbox', () => {
  it('takes the first letter of a name for the avatar', () => {
    expect([initialOf('cara'), initialOf('  Éva Lu'), initialOf('')]).toEqual(['C', 'É', '?']);
  });

  it('lists conversations with an initial and the unread count, and opens one', async () => {
    mockApi.listDms.mockResolvedValue({
      items: [thread({ unread: 2 }), thread({ id: null, other: { userId: 'u-dan', displayName: 'Dan' }, unread: 0, lastMessage: null, lastMessageAt: null })],
      nextCursor: null,
      unreadTotal: 2,
    });
    render(<Inbox />);
    fireEvent.press(await screen.findByRole('button', { name: 'Cara, 2 unread messages, See you at six' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/messages/[userId]', params: { userId: 'u-cara' } });
    expect(screen.getByText('C', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('D', { includeHiddenElements: true })).toBeTruthy();
  });

  it('starts a message from the compose icon', async () => {
    mockApi.listDms.mockResolvedValue({ items: [], nextCursor: null, unreadTotal: 0 });
    render(<Inbox />);
    fireEvent.press(await screen.findByRole('button', { name: 'New message' }));
    expect(mockPush).toHaveBeenLastCalledWith('/messages/new');
    expect(screen.getByText(/No messages yet/)).toBeTruthy();
  });
});

describe('conversation screen', () => {
  it('shows the messages and marks what is on screen as read', async () => {
    mockApi.getDm.mockResolvedValue(convo({ thread: thread({ readSeq: 0, unread: 1, lastSeq: 2 }) }));
    render(<Conversation />);
    expect(await screen.findByText('Dinner?')).toBeTruthy();
    expect(screen.getByText('Sounds good')).toBeTruthy();
    await waitFor(() => expect(mockApi.markRead).toHaveBeenCalledWith(THREAD, 2));
    expect(mockApi.markRead).toHaveBeenCalledTimes(1);
  });

  it('does not mark anything read when everything already is', async () => {
    mockApi.getDm.mockResolvedValue(convo());
    render(<Conversation />);
    await screen.findByText('Dinner?');
    expect(mockApi.markRead).not.toHaveBeenCalled();
  });

  it('invites a first message when there is no history', async () => {
    mockApi.getDm.mockResolvedValue({ thread: thread({ id: null, lastSeq: 0, readSeq: 0, lastMessage: null, lastMessageAt: null }), messages: [], nextBefore: null });
    render(<Conversation />);
    expect(await screen.findByText('No messages yet. Say hello to Cara.')).toBeTruthy();
    expect(mockApi.markRead).not.toHaveBeenCalled();
  });

  it('sends text once per draft and shows it straight away', async () => {
    mockApi.getDm.mockResolvedValue(convo());
    const sent: SentDm = { thread: thread({ lastSeq: 3, readSeq: 3 }), message: message(4, 'On my way', { senderId: 'u-me', seq: 3 }) };
    mockApi.sendDm.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValueOnce(sent);
    render(<Conversation />);
    fireEvent.changeText(await screen.findByLabelText('Message Cara'), '  On my way ');
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('On my way')).toBeTruthy();
    const [first, retry] = mockApi.sendDm.mock.calls.map(([input]) => input);
    expect(retry!.requestId).toBe(first!.requestId);
    expect(first).toMatchObject({ recipientId: 'u-cara', body: 'On my way', mediaIds: [], source: null });
  });

  it('refuses an empty message without asking the server', async () => {
    mockApi.getDm.mockResolvedValue(convo());
    render(<Conversation />);
    await screen.findByText('Dinner?');
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Use 1–2000 characters for a message.')).toBeTruthy();
    expect(mockApi.sendDm).not.toHaveBeenCalled();
  });

  it('sends a private reply with its source, names who will see it, and drops the source after sending', async () => {
    mockParams = { userId: 'u-cara', postId: 'p-1', about: 'Cara’s post' };
    mockApi.getDm.mockResolvedValue(convo());
    mockApi.sendDm.mockResolvedValue({ thread: thread({ lastSeq: 3, readSeq: 3 }), message: message(4, 'Count me in', { senderId: 'u-me', seq: 3 }) });
    render(<Conversation />);
    expect(await screen.findByText('Replying privately to Cara’s post. Only Cara will see this.')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Message Cara'), 'Count me in');
    fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(mockApi.sendDm).toHaveBeenCalledWith(expect.objectContaining({ source: { postId: 'p-1', replyId: null, chatId: null } })));
    await waitFor(() => expect(screen.queryByText(/Replying privately/)).toBeNull());
  });

  it('lets the person send an ordinary message instead of a private reply', async () => {
    mockParams = { userId: 'u-cara', replyId: 'r-1', about: 'Cara’s reply' };
    mockApi.getDm.mockResolvedValue(convo());
    render(<Conversation />);
    fireEvent.press(await screen.findByRole('button', { name: 'Send as an ordinary message instead' }));
    expect(screen.queryByText(/Replying privately/)).toBeNull();
  });

  it('shows a quote on a private reply, and says when its source is gone', async () => {
    mockApi.getDm.mockResolvedValue(
      convo({
        messages: [
          message(2, 'Gone now', { source: { kind: 'post', available: false } }),
          message(1, 'Count me in', { source: { kind: 'post', available: true, postId: 'p', replyId: null, bubbleId: 'b', bubbleName: 'Book club', authorName: 'Cara', excerpt: 'Tacos?' } }),
        ],
      }),
    );
    render(<Conversation />);
    expect(await screen.findByText('Replying to Cara’s post in Book club')).toBeTruthy();
    expect(screen.getByText('Tacos?')).toBeTruthy();
    expect(screen.getByText('Replying to a post that’s no longer available')).toBeTruthy();
  });

  it('turns the composer into a notice when sending is closed, and offers unblock only to the blocker', async () => {
    mockApi.getDm.mockResolvedValue(convo({ thread: thread({ canSend: false }) }));
    const { unmount } = render(<Conversation />);
    expect(await screen.findByText(/You can’t send messages to this person right now/)).toBeTruthy();
    expect(screen.queryByLabelText('Message Cara')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unblock Cara' })).toBeNull();
    expect(screen.getByText('Dinner?')).toBeTruthy();
    unmount();

    mockApi.getDm.mockResolvedValue(convo({ thread: thread({ canSend: false, blockedByMe: true }) }));
    mockApi.setBlock.mockResolvedValue({ userId: 'u-cara', blockedByMe: false });
    render(<Conversation />);
    fireEvent.press(await screen.findByRole('button', { name: 'Unblock Cara' }));
    await waitFor(() => expect(mockApi.setBlock).toHaveBeenCalledWith('u-cara', false));
  });

  it('offers to introduce, and to remove an introduced connection, from the menu', async () => {
    mockApi.getDm.mockResolvedValue(convo({ thread: thread({ introduced: true }) }));
    mockApi.removeConnection.mockResolvedValue({ userId: 'u-cara', stillConnected: false });
    const labels = () => (alert.mock.calls.at(-1)?.[2] ?? []).map((b) => b.text);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<Conversation />);

    fireEvent.press(await screen.findByRole('button', { name: 'Options for Cara' }));
    expect(labels()).toEqual(['Introduce to someone…', 'Remove connection', 'Block', 'Cancel']);
    alert.mock.calls[0]?.[2]?.[0]?.onPress?.();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/introduce/[userId]', params: { userId: 'u-cara', name: 'Cara' } });

    alert.mock.calls[0]?.[2]?.[1]?.onPress?.();
    await act(async () => alert.mock.calls.at(-1)?.[2]?.[1]?.onPress?.());
    expect(mockApi.removeConnection).toHaveBeenCalledWith('u-cara');
  });

  it('leaves out Remove connection for people you only share a bubble with', async () => {
    mockApi.getDm.mockResolvedValue(convo());
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    render(<Conversation />);
    fireEvent.press(await screen.findByRole('button', { name: 'Options for Cara' }));
    expect((alert.mock.calls[0]?.[2] ?? []).map((b) => b.text)).toEqual(['Introduce to someone…', 'Block', 'Cancel']);
  });

  it('says when the conversation is not available, and lets a failed load be retried', async () => {
    mockApi.getDm.mockRejectedValueOnce(new BubbleError('not_found', 'Person not found.'));
    const { unmount } = render(<Conversation />);
    expect(await screen.findByText('This conversation isn’t available')).toBeTruthy();
    unmount();

    mockApi.getDm.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValueOnce(convo());
    render(<Conversation />);
    fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Dinner?')).toBeTruthy();
  });

  it('uploads a file for this person and sends it with the message', async () => {
    mockApi.getDm.mockResolvedValue(convo());
    mockPick.mockResolvedValue({ files: [{ uri: 'file:///a.jpg', contentType: 'image/jpeg', byteSize: 1000, durationMs: null, width: 10, height: 10 }], problems: [] });
    mockApi.beginDmUpload.mockResolvedValue({ mediaId: '00000000-0000-4000-8000-0000000000aa', path: 'direct/00000000-0000-4000-8000-0000000000aa' });
    global.fetch = jest.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) }) as unknown as typeof fetch;
    mockMedia.uploadFile.mockResolvedValue(undefined);
    mockMedia.finishUpload.mockResolvedValue(undefined);
    mockApi.sendDm.mockResolvedValue({ thread: thread({ lastSeq: 3, readSeq: 3 }), message: message(4, '', { senderId: 'u-me', seq: 3 }) });
    render(<Conversation />);
    fireEvent.press(await screen.findByRole('button', { name: 'Add photos or videos' }));
    await waitFor(() => expect(mockMedia.finishUpload).toHaveBeenCalled());
    expect(mockApi.beginDmUpload).toHaveBeenCalledWith(expect.objectContaining({ recipientId: 'u-cara', contentType: 'image/jpeg' }));
    expect(mockMedia.uploadFile).toHaveBeenCalledWith('direct/00000000-0000-4000-8000-0000000000aa', expect.anything(), 'image/jpeg');
    // A message may be only a file.
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Send' })));
    await waitFor(() =>
      expect(mockApi.sendDm).toHaveBeenCalledWith(expect.objectContaining({ body: '', mediaIds: ['00000000-0000-4000-8000-0000000000aa'] })),
    );
  });
});

describe('new message screen', () => {
  const people: Contact[] = [
    { userId: 'u-cara', displayName: 'Cara', bubbles: ['Book club', 'Hiking'], blockedByMe: false },
    { userId: 'u-dan', displayName: 'Dan', bubbles: ['Hiking'], blockedByMe: true },
  ];

  it('lists people from your bubbles, narrows by search and opens the conversation', async () => {
    mockApi.listContacts.mockResolvedValue(people);
    render(<NewMessage />);
    expect(await screen.findByText('Book club · Hiking')).toBeTruthy();
    expect(screen.getByText('Hiking · Blocked')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Search people'), 'dan');
    expect(screen.queryByText('Cara')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Search people'), 'cara');
    fireEvent.press(screen.getByRole('button', { name: 'Message Cara, Book club, Hiking' }));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/messages/[userId]', params: { userId: 'u-cara' } });
  });

  it('explains when there is no one to message', async () => {
    mockApi.listContacts.mockResolvedValue([]);
    render(<NewMessage />);
    expect(await screen.findByText(/You can message people you’re connected with/)).toBeTruthy();
  });
});

describe('members list', () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
  const member = (userId: string, displayName: string) => ({ userId, displayName, role: 'member' as const });
  const bubble = { id: 'b-1', name: 'Book club', role: 'member', members: [member('u-me', 'Ada'), member('u-cara', 'Cara')] } as unknown as Bubble;

  it('opens someone’s page, and offers a message to everyone but yourself', () => {
    const onMessage = jest.fn();
    const onOpen = jest.fn();
    render(<PeopleStrip bubble={bubble} userId="u-me" busy={false} onSetRole={jest.fn()} onRemove={jest.fn()} onOpen={onOpen} onMessage={onMessage} />);
    fireEvent.press(screen.getByRole('button', { name: 'Cara' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-cara' }));
    sheet.mockImplementationOnce((options) => expect(options.options).toEqual(['See their page', 'Cancel']));
    fireEvent(screen.getByRole('button', { name: 'You' }), 'longPress');
    sheet.mockImplementationOnce((options, callback) => {
      expect(options.options).toEqual(['See their page', 'Send a message', 'Cancel']);
      callback(1);
    });
    fireEvent(screen.getByRole('button', { name: 'Cara' }), 'longPress');
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-cara' }));
  });

  it('lets a host change roles, and asks before removing anyone', () => {
    const onSetRole = jest.fn();
    const onRemove = jest.fn();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const mine = { ...bubble, role: 'admin', members: [{ ...member('u-me', 'Ada'), role: 'admin' }, member('u-cara', 'Cara')] } as unknown as Bubble;
    render(<PeopleStrip bubble={mine} userId="u-me" busy={false} onSetRole={onSetRole} onRemove={onRemove} onOpen={jest.fn()} onMessage={jest.fn()} />);
    const pick = (label: string) => {
      sheet.mockImplementationOnce((options, callback) => callback(options.options.indexOf(label)));
      fireEvent(screen.getByRole('button', { name: 'Cara' }), 'longPress');
    };
    pick('Make co-host');
    expect(onSetRole).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-cara' }), 'admin');
    pick('Remove from bubble');
    expect(onRemove).not.toHaveBeenCalled();
    alert.mock.lastCall![2]!.find((b) => b.text === 'Remove')!.onPress!();
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-cara' }));
    pick('Cancel');
    expect(onSetRole).toHaveBeenCalledTimes(1);
  });

  it('leaves demoting and removing a co-host to the host', () => {
    const labels: string[][] = [];
    const mine = {
      ...bubble,
      role: 'admin',
      hostId: 'u-host',
      members: [{ ...member('u-host', 'Hal'), role: 'admin', host: true }, { ...member('u-me', 'Ada'), role: 'admin' }, { ...member('u-cara', 'Cara'), role: 'admin' }, member('u-dan', 'Dan')],
    } as unknown as Bubble;
    const open = (who: string, viewer: string) => {
      sheet.mockImplementationOnce((options) => labels.push(options.options));
      render(<PeopleStrip bubble={mine} userId={viewer} busy={false} onSetRole={jest.fn()} onRemove={jest.fn()} onOpen={jest.fn()} onMessage={jest.fn()} />);
      fireEvent(screen.getByRole('button', { name: new RegExp(`^${who}`) }), 'longPress');
      screen.unmount();
      return labels[labels.length - 1]!;
    };
    expect(open('Cara', 'u-me')).not.toContain('Make member');
    expect(open('Cara', 'u-me')).not.toContain('Remove from bubble');
    expect(open('Hal', 'u-me')).not.toContain('Remove from bubble');
    expect(open('Dan', 'u-me')).toContain('Remove from bubble');
    expect(open('Cara', 'u-host')).toEqual(expect.arrayContaining(['Make member', 'Remove from bubble']));
  });

  it('lets only the host hand the bubble over, after asking', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const onMakeHost = jest.fn();
    const mine = {
      ...bubble,
      role: 'admin',
      hostId: 'u-host',
      members: [{ ...member('u-host', 'Hal'), role: 'admin', host: true }, { ...member('u-me', 'Ada'), role: 'admin' }, member('u-dan', 'Dan')],
    } as unknown as Bubble;
    const labelsFor = (viewer: string, who: string, answer?: string) => {
      let seen: string[] = [];
      sheet.mockImplementationOnce((options, callback) => {
        seen = options.options;
        if (answer) callback(options.options.indexOf(answer));
      });
      const view = render(<PeopleStrip bubble={mine} userId={viewer} busy={false} onSetRole={jest.fn()} onRemove={jest.fn()} onMakeHost={onMakeHost} onOpen={jest.fn()} onMessage={jest.fn()} />);
      fireEvent(screen.getByRole('button', { name: new RegExp(`^${who}`) }), 'longPress');
      view.unmount();
      return seen;
    };
    expect(labelsFor('u-me', 'Dan')).not.toContain('Make host');
    expect(labelsFor('u-host', 'You')).not.toContain('Make host');
    labelsFor('u-host', 'Dan', 'Make host');
    expect(onMakeHost).not.toHaveBeenCalled();
    alert.mock.lastCall![2]!.find((b) => b.text === 'Make host')!.onPress!();
    expect(onMakeHost).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u-dan' }));
  });
});
