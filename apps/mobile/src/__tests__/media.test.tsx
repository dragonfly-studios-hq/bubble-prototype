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
  api: { createPost: jest.fn(), beginUpload: jest.fn() },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
  useLocalSearchParams: () => ({ bubbleId: 'b-1' }),
}));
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
  }

  it('uploads a picked photo and posts it without any text', async () => {
    mockApi.createPost.mockResolvedValue({} as Post);
    await addPhoto();
    expect(mockMedia.uploadFile).toHaveBeenCalledWith('b-1/m-1', expect.any(ArrayBuffer), 'image/jpeg');
    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalled());
    expect(mockApi.createPost.mock.calls[0]![0]).toMatchObject({ body: '', mediaIds: ['00000000-0000-4000-8000-00000000000a'] });
    expect(mockBack).toHaveBeenCalled();
  });

  it('blocks posting while a file is uploading', async () => {
    mockMedia.finishUpload.mockReturnValue(new Promise(() => {}));
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    await screen.findByLabelText('photo 1, uploading');
    expect(screen.getByRole('button', { name: 'Post' }).props.accessibilityState.disabled).toBe(true);
  });

  it('lets a failed upload be retried without reserving a second slot, then posts', async () => {
    mockMedia.uploadFile.mockRejectedValueOnce(new BubbleError('network', 'Could not reach Bubble.'));
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    await screen.findByLabelText('photo 1, Could not reach Bubble.');

    fireEvent.press(screen.getByRole('button', { name: 'Post' }));
    expect(await screen.findByText('Retry or remove the files that didn’t upload, then post.')).toBeTruthy();
    expect(mockApi.createPost).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'Retry photo 1' }));
    await screen.findByLabelText('photo 1, ready');
    expect(mockApi.beginUpload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Retry or remove the files that didn’t upload, then post.')).toBeNull();
  });

  it('offers no retry for a file the server refused, only removal', async () => {
    mockMedia.finishUpload.mockRejectedValueOnce(new BubbleError('invalid_input', 'That file isn’t a supported photo or video.'));
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    await screen.findByLabelText('photo 1, That file isn’t a supported photo or video.');
    expect(screen.queryByRole('button', { name: 'Retry photo 1' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Remove photo 1' }));
    expect(screen.queryByLabelText(/^photo 1/)).toBeNull();
  });

  it('shows why a chosen file was turned down', async () => {
    mockPick.mockResolvedValue({ files: [], problems: [LENGTH_PROBLEM] });
    render(<NewPost />);
    fireEvent.press(screen.getByRole('button', { name: 'Add photos or videos' }));
    expect(await screen.findByText(LENGTH_PROBLEM)).toBeTruthy();
    expect(mockApi.beginUpload).not.toHaveBeenCalled();
  });
});
