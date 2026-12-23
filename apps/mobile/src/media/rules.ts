import { schemas, type Attachment, type MediaType } from '@bubble/shared';

const { maxFiles, maxBytes, maxVideoMs } = schemas.MEDIA_LIMITS;

/** Photos are shrunk before upload; phones shoot far more pixels than a feed shows. */
export const MAX_EDGE = 2048;
export const JPEG_QUALITY = 0.8;

/** What the picker tells us about a choice. Duration is in milliseconds. */
export type PickedAsset = {
  uri: string;
  type?: 'image' | 'video' | 'livePhoto' | 'pairedVideo' | null;
  mimeType?: string;
  fileName?: string | null;
  width: number;
  height: number;
  duration?: number | null;
  fileSize?: number;
};

/** A file ready to upload, after any compression. */
export type PreparedFile = {
  uri: string;
  contentType: MediaType;
  byteSize: number;
  durationMs: number | null;
  width: number;
  height: number;
};

export const remainingSlots = (used: number) => Math.max(0, maxFiles - used);

export const isVideo = (asset: Pick<PickedAsset, 'type' | 'mimeType'>) =>
  asset.type === 'video' || (asset.mimeType?.startsWith('video/') ?? false);

// GIFs keep their animation only if they are not re-encoded, so they upload as they are.
export const isGif = (asset: Pick<PickedAsset, 'mimeType' | 'fileName' | 'uri'>) =>
  asset.mimeType === 'image/gif' || /\.gif$/i.test(asset.fileName ?? asset.uri);

export const SIZE_PROBLEM = 'That file is larger than 20 MB. Choose a smaller one.';
export const LENGTH_PROBLEM = 'Videos can be up to 30 seconds. Trim it, then try again.';
export const UNREADABLE_PROBLEM = 'We couldn’t read that file. Choose another one.';

/** Returns why a file can't be sent, or null. The server checks the same limits against the real bytes. */
export function limitProblem(file: { byteSize: number; durationMs: number | null }): string | null {
  if (file.byteSize <= 0) return UNREADABLE_PROBLEM;
  if (file.byteSize > maxBytes) return SIZE_PROBLEM;
  if (file.durationMs !== null && file.durationMs > maxVideoMs) return LENGTH_PROBLEM;
  return null;
}

/** The resize that brings the long edge down to MAX_EDGE, or null when the photo is already small enough. */
export function resizeFor(width: number, height: number): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= MAX_EDGE) return null;
  return width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE };
}

/** The type a picked asset will upload as. Videos must already be MP4; everything else but GIF becomes JPEG. */
export function uploadType(asset: PickedAsset): MediaType {
  if (isVideo(asset)) return 'video/mp4';
  return isGif(asset) ? 'image/gif' : 'image/jpeg';
}

export const isVideoFile = (item: Pick<Attachment, 'contentType'>) => item.contentType === 'video/mp4';

/** "1 photo", "2 photos and 1 video": a line for screen readers describing a post's files. */
export function describeAttachments(items: Pick<Attachment, 'contentType'>[]): string {
  const videos = items.filter(isVideoFile).length;
  const photos = items.length - videos;
  const parts = [
    photos ? `${photos} ${photos === 1 ? 'photo' : 'photos'}` : null,
    videos ? `${videos} ${videos === 1 ? 'video' : 'videos'}` : null,
  ].filter(Boolean);
  return parts.join(' and ');
}

/** "0:05" style label for a video's length. */
export function formatDuration(ms: number | null): string {
  const seconds = Math.max(0, Math.round((ms ?? 0) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
