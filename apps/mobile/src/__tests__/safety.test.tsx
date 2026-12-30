import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type DmMessage, type Report } from '@bubble/shared';
import { ActionSheetIOS, Alert } from 'react-native';

import { MessageBubble } from '@/messages/MessageBubble';
import { api } from '@/lib/supabase';
import { DeletionPanel } from '@/safety/DeletionPanel';
import { MutePanel } from '@/safety/MutePanel';
import { ReportsPanel } from '@/safety/ReportsPanel';
import { ReportSheet } from '@/safety/ReportSheet';
import { mutedUntil, receivedCopy, reportHeadline, reportKind } from '@/safety/rules';

jest.mock('@/lib/supabase', () => ({
  api: {
    report: jest.fn(),
    listMutes: jest.fn(),
    getMute: jest.fn(),
    muteBubble: jest.fn(),
    setMute: jest.fn(),
    listReports: jest.fn(),
    resolveReport: jest.fn(),
    getAccountDeletion: jest.fn(),
    requestAccountDeletion: jest.fn(),
    cancelAccountDeletion: jest.fn(),
  },
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const mockApi = jest.mocked(api);
const BUBBLE = '00000000-0000-4000-8000-00000000b001';
const POST = '00000000-0000-4000-8000-00000000a001';

const report = (overrides: Partial<Report> = {}): Report => ({
  id: '00000000-0000-4000-8000-00000000c001',
  kind: 'reply',
  reason: 'harassment',
  detail: '',
  excerpt: 'Not nice',
  postId: POST,
  replyId: '00000000-0000-4000-8000-00000000d001',
  eventId: null,
  createdAt: '2030-01-02T00:00:00Z',
  author: { userId: 'u-bob', displayName: 'Bob' },
  ...overrides,
});

// Pressing the second button of an alert, the way a person taps its confirm action.
const confirmAlert = () => jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());

beforeEach(() => {
  jest.resetAllMocks();
  jest.restoreAllMocks();
});

describe('report wording', () => {
  it('names the kind and says who will see it', () => {
    expect(reportKind({ postId: 'p' })).toBe('post');
    expect(reportKind({ replyId: 'r' })).toBe('reply');
    expect(reportKind({ messageId: 'm' })).toBe('message');
    expect(reportKind({ personId: 'u' })).toBe('person');
    expect(receivedCopy('person')).toMatch(/bubbled team only, not to any bubble’s hosts/);
    expect(receivedCopy('message')).toMatch(/Bubble hosts can’t see what’s sent to you privately/);
    expect(receivedCopy('post')).toMatch(/hosts will review/);
    expect(reportKind({ words: 'list', id: 'i' })).toBe('List entry');
    expect(receivedCopy(reportKind({ words: 'thanks', id: 'e', authorId: 'u' }))).toMatch(/hosts will review/);
    expect(receivedCopy(reportKind({ words: 'introduction', id: 'i' }))).toMatch(/bubbled team only/);
    expect(receivedCopy(reportKind({ words: 'merge_ask', id: 'a' }))).toMatch(/bubbled team only/);
    expect(reportHeadline(report({ kind: 'words' }))).toBe('Host’s note by Bob');
    expect(reportHeadline(report())).toBe('Reply by Bob');
    expect(reportHeadline(report({ kind: 'post', author: null }))).toBe('Post');
  });
});

describe('reporting', () => {
  it('needs a reason, sends it with the detail, and then explains who sees it', async () => {
    mockApi.report.mockResolvedValue({ id: 'r1', status: 'received' });
    const onClose = jest.fn();
    render(<ReportSheet target={{ postId: POST }} onClose={onClose} />);

    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled();
    fireEvent.press(screen.getByRole('radio', { name: 'Spam' }));
    fireEvent.changeText(screen.getByLabelText('Anything else we should know? (optional)'), 'Selling things');
    fireEvent.press(screen.getByRole('button', { name: 'Send report' }));

    await screen.findByText('Thanks for telling us');
    expect(mockApi.report).toHaveBeenCalledWith({ postId: POST }, 'spam', 'Selling things');
    expect(screen.getByText(/hosts will review it/)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('tells a private-message reporter that bubble hosts cannot see it', async () => {
    mockApi.report.mockResolvedValue({ id: 'r1', status: 'received' });
    render(<ReportSheet target={{ messageId: 'm1' }} onClose={jest.fn()} />);
    fireEvent.press(screen.getByRole('radio', { name: 'Harassment or bullying' }));
    fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    await screen.findByText(/Bubble hosts can’t see what’s sent to you privately/);
  });

  it('shows the problem and stays open when sending fails', async () => {
    mockApi.report.mockRejectedValue(new BubbleError('unknown', 'You have sent a lot of reports today. Try again tomorrow.'));
    render(<ReportSheet target={{ replyId: 'r1' }} onClose={jest.fn()} />);
    fireEvent.press(screen.getByRole('radio', { name: 'Something else' }));
    fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
    await screen.findByText(/sent a lot of reports/);
    expect(screen.queryByText('Thanks for telling us')).toBeNull();
  });

  it('opens the report form from a long press on someone else’s message only', () => {
    const message: DmMessage = {
      id: 'm1',
      threadId: 't1',
      seq: 1,
      senderId: 'u-cara',
      senderName: 'Cara',
      body: 'Hi',
      createdAt: '2030-01-02T00:00:00Z',
      source: null,
      attachments: [],
    };
    const onReport = jest.fn();
    render(<MessageBubble message={message} mine={false} onReport={onReport} />);
    fireEvent(screen.getByLabelText(/Cara, .*Hi/), 'longPress');
    expect(onReport).toHaveBeenCalledTimes(1);
  });
});

describe('muting a bubble', () => {
  it('asks how long to mute for, and turns alerts back on in one tap', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_, done) => done(2));
    const UNTIL = '2030-01-02T09:00:00.000Z';
    mockApi.getMute.mockResolvedValue({ muted: false, until: null });
    mockApi.muteBubble.mockResolvedValue({ muted: true, until: UNTIL });
    mockApi.setMute.mockResolvedValue([]);
    render(<MutePanel bubbleId={BUBBLE} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Mute this bubble' }));
    await screen.findByRole('button', { name: 'Turn alerts back on' });
    expect(sheet.mock.calls[0]?.[0].options).toEqual(['For 1 hour', 'For 8 hours', 'For 1 day', 'For 1 week', 'Until I turn it back on', 'Cancel']);
    expect(mockApi.muteBubble).toHaveBeenCalledWith(BUBBLE, 24);

    fireEvent.press(screen.getByRole('button', { name: 'Turn alerts back on' }));
    await screen.findByRole('button', { name: 'Mute this bubble' });
    expect(mockApi.setMute).toHaveBeenCalledWith(BUBBLE, false);
    sheet.mockRestore();
  });

  it('mutes for good when that is chosen, and does nothing on cancel', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_, done) => done(5));
    mockApi.getMute.mockResolvedValue({ muted: false, until: null });
    render(<MutePanel bubbleId={BUBBLE} />);
    fireEvent.press(await screen.findByRole('button', { name: 'Mute this bubble' }));
    expect(mockApi.muteBubble).not.toHaveBeenCalled();

    sheet.mockImplementation((_, done) => done(4));
    mockApi.muteBubble.mockResolvedValue({ muted: true, until: null });
    fireEvent.press(screen.getByRole('button', { name: 'Mute this bubble' }));
    await screen.findByRole('button', { name: 'Turn alerts back on' });
    expect(mockApi.muteBubble).toHaveBeenCalledWith(BUBBLE, null);
    sheet.mockRestore();
  });

  it('starts muted when the bubble is already muted, and hides itself if it cannot tell', async () => {
    mockApi.getMute.mockResolvedValue({ muted: true, until: null });
    const view = render(<MutePanel bubbleId={BUBBLE} />);
    await screen.findByRole('button', { name: 'Turn alerts back on' });
    view.unmount();

    mockApi.getMute.mockRejectedValue(new Error('offline'));
    render(<MutePanel bubbleId={BUBBLE} />);
    await act(async () => {});
    expect(screen.queryByRole('button', { name: /Mute this bubble|Turn alerts back on/ })).toBeNull();
  });
});

describe('how long a mute lasts', () => {
  it('says when it ends', () => {
    const now = new Date(2030, 0, 2, 8, 0);
    expect(mutedUntil(null, now)).toBe('');
    expect(mutedUntil(new Date(2030, 0, 2, 21, 30).toISOString(), now)).toMatch(/^until .*9:30/);
    expect(mutedUntil(new Date(2030, 0, 4, 21, 30).toISOString(), now)).toMatch(/^until \w+ .*9:30/);
    expect(mutedUntil(new Date(2030, 1, 20, 21, 30).toISOString(), now)).toMatch(/^until \w+ 20$/);
  });
});

describe('reviewing reports', () => {
  it('shows nothing when no one has reported anything', async () => {
    mockApi.listReports.mockResolvedValue([]);
    render(<ReportsPanel bubbleId={BUBBLE} />);
    await act(async () => {});
    expect(screen.queryByText(/Reported content/)).toBeNull();
  });

  it('lists reports without any reporter, and removes content after confirming', async () => {
    const item = report({ detail: 'rude to me' });
    mockApi.listReports.mockResolvedValueOnce([item]).mockResolvedValue([]);
    mockApi.resolveReport.mockResolvedValue(undefined);
    const alert = confirmAlert();
    render(<ReportsPanel bubbleId={BUBBLE} />);

    await screen.findByText('Reported content (1)');
    expect(screen.getByText('Reply by Bob')).toBeTruthy();
    expect(screen.getByText('Not nice')).toBeTruthy();
    expect(screen.getByText('“rude to me”')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(mockApi.resolveReport).toHaveBeenCalledWith(item.id, 'remove'));
    expect(alert).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText(/Reported content/)).toBeNull());
  });

  it('keeps content, and opens the post for context', async () => {
    const item = report();
    mockApi.listReports.mockResolvedValueOnce([item]).mockResolvedValue([]);
    mockApi.resolveReport.mockResolvedValue(undefined);
    render(<ReportsPanel bubbleId={BUBBLE} />);

    await screen.findByText('Reported content (1)');
    fireEvent.press(screen.getByRole('button', { name: 'Open' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/post/[postId]', params: { postId: POST } });
    fireEvent.press(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(mockApi.resolveReport).toHaveBeenCalledWith(item.id, 'dismiss'));
  });
});

describe('deleting an account', () => {
  const pending = { requestedAt: '2030-01-02T00:00:00Z', deleteAfter: '2030-01-09T00:00:00Z' };

  it('asks first, then shows the date and lets the person cancel', async () => {
    mockApi.getAccountDeletion.mockResolvedValue(null);
    mockApi.requestAccountDeletion.mockResolvedValue(pending);
    mockApi.cancelAccountDeletion.mockResolvedValue(undefined);
    const alert = confirmAlert();
    render(<DeletionPanel />);

    fireEvent.press(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(alert.mock.calls[0]?.[1]).toMatch(/In 7 days/);
    await screen.findByText(/scheduled to be deleted on/);
    expect(mockApi.requestAccountDeletion).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByRole('button', { name: 'Cancel deletion' }));
    await screen.findByRole('button', { name: 'Delete my account' });
    expect(mockApi.cancelAccountDeletion).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the person keeps their account', async () => {
    mockApi.getAccountDeletion.mockResolvedValue(null);
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[0]?.onPress?.());
    render(<DeletionPanel />);
    fireEvent.press(await screen.findByRole('button', { name: 'Delete my account' }));
    expect(mockApi.requestAccountDeletion).not.toHaveBeenCalled();
  });

  it('opens already pending, and does not offer deletion when it cannot check', async () => {
    mockApi.getAccountDeletion.mockResolvedValue(pending);
    const view = render(<DeletionPanel />);
    await screen.findByRole('button', { name: 'Cancel deletion' });
    view.unmount();

    mockApi.getAccountDeletion.mockRejectedValue(new Error('offline'));
    render(<DeletionPanel />);
    await screen.findByText(/Couldn’t check your account/);
    expect(screen.queryByRole('button', { name: 'Delete my account' })).toBeNull();
  });
});
