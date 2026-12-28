import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type Attachment, type Post } from '@bubble/shared';

import NewPost from '@/app/(signed-in)/new-post';
import { postSummary } from '@/feed/rules';
import { api, media } from '@/lib/supabase';
import { pickFiles } from '@/media/pick';
import {
  describeAttachments,
  formatDuration,
  limitProblem,
  LENGTH_PROBLEM,
  remainingSlots,
  resizeFor,
  SIZE_PROBLEM,
  uploadType,
} from '@/media/rules';

jest.mock('@/lib/supabase', () => ({
  api: { createPost: jest.fn(), beginUpload: jest.fn(), listContacts: jest.fn().mockResolvedValue([]) },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ bubbleId: 'b-1' }),
}));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: [{ id: 'b-1', name: 'Book Club', role: 'member' }] } }) }));
const mockBack = jest.fn();
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));

const mockApi = jest.mocked(api);
const mockMedia = jest.mocked(media);
const mockPick = jest.mocked(pickFiles);

const photo = { uri: 'file:///a.jpg', contentType: 'image/jpeg' as const, byteSize: 1000, durationMs: null, width: 10, height: 10 };
const attachment = (contentType: Attachment['contentType']): Attachment => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  path: 'b/m',
  contentType,
  byteSize: 1,
  durationMs: null,
  width: null,
  height: null,
});

describe('media rules', () => {
  it('enforces the file size and video length limits', () => {
    expect(limitProblem({ byteSize: 20 * 1024 * 1024 + 1, durationMs: null })).toBe(SIZE_PROBLEM);
    expect(limitProblem({ byteSize: 1000, durationMs: 31_000 })).toBe(LENGTH_PROBLEM);
    expect(limitProblem({ byteSize: 1000, durationMs: 30_000 })).toBeNull();
  });

  it('only shrinks photos that are larger than the maximum edge', () => {
    expect(resizeFor(1000, 800)).toBeNull();
    expect(resizeFor(4000, 3000)).toEqual({ width: 2048 });
    expect(resizeFor(3000, 4000)).toEqual({ height: 2048 });
  });

  it('keeps GIFs and videos as they are and turns other photos into JPEG', () => {
    expect(uploadType({ uri: 'a.gif', width: 1, height: 1, mimeType: 'image/gif' })).toBe('image/gif');
    expect(uploadType({ uri: 'a.mov', width: 1, height: 1, type: 'video' })).toBe('video/mp4');
    expect(uploadType({ uri: 'a.heic', width: 1, height: 1, type: 'image', mimeType: 'image/heic' })).toBe('image/jpeg');
  });

  it('describes files for screen readers and shows video length', () => {
    expect(describeAttachments([attachment('image/jpeg'), attachment('image/png'), attachment('video/mp4')])).toBe('2 photos and 1 video');
    expect(describeAttachments([])).toBe('');
    expect(formatDuration(5400)).toBe('0:05');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(remainingSlots(5)).toBe(0);
  });

  it('describes a post that has only files', () => {
    const only = { activity: null, body: '', attachments: [attachment('video/mp4')] } as Pick<Post, 'activity' | 'body' | 'attachments'>;
    expect(postSummary(only)).toBe('1 video');
  });
});

describe('composer with files', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIds = 0;
    jest.spyOn(global, 'fetch').mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) } as Response);
    mockApi.beginUpload.mockResolvedValue({ mediaId: '00000000-0000-4000-8000-00000000000a', path: 'b-1/m-1' });
    mockMedia.uploadFile.mockResolvedValue(undefined);
    mockMedia.finishUpload.mockResolvedValue(undefined);
    mockPick.mockResolvedValue({ files: [photo], problems: [] });
  });

  async function addPhoto() {
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    await screen.findByLabelText('photo 1, ready');
    fireEvent.changeText(screen.getByLabelText('What’s the tea?'), 'Look at this');
  }

  it('uploads a picked photo when you post, and posts it without any details', async () => {
    mockApi.createPost.mockResolvedValue({} as Post);
    await addPhoto();
    expect(mockMedia.uploadFile).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalled());
    expect(mockApi.beginUpload).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: 'b-1', contentType: 'image/jpeg' }));
    expect(mockMedia.uploadFile).toHaveBeenCalledWith('b-1/m-1', expect.any(ArrayBuffer), 'image/jpeg');
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({ body: '', mediaIds: ['00000000-0000-4000-8000-00000000000a'] });
    expect(mockBack).toHaveBeenCalled();
  });

  it('lets a failed upload be retried without reserving a second slot, then posts', async () => {
    mockApi.createPost.mockResolvedValue({} as Post);
    mockMedia.uploadFile.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.'));
    await addPhoto();
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalled());
    expect(mockApi.beginUpload).toHaveBeenCalledTimes(1);
  });

  it('removes a file the server refused and says so, without posting', async () => {
    mockMedia.finishUpload.mockRejectedValueOnce(new BubbleError('invalid_input', 'That file isn’t a supported photo or video.'));
    await addPhoto();
    fireEvent.press(screen.getByRole('button', { name: 'Spill it' }));
    expect(await screen.findByText(/That file isn’t a supported photo or video\. We removed it/)).toBeTruthy();
    expect(screen.queryByLabelText(/^photo 1/)).toBeNull();
    expect(mockApi.createPost).not.toHaveBeenCalled();
  });

  it('shows why a chosen file was turned down', async () => {
    mockPick.mockResolvedValue({ files: [], problems: [LENGTH_PROBLEM] });
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    expect(await screen.findByText(LENGTH_PROBLEM)).toBeTruthy();
    expect(mockApi.beginUpload).not.toHaveBeenCalled();
  });
});
