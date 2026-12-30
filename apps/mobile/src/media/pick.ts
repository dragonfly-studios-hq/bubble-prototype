import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import {
  JPEG_QUALITY,
  UNREADABLE_PROBLEM,
  isGif,
  isVideo,
  limitProblem,
  resizeFor,
  type PickedAsset,
  type PreparedFile,
} from './rules';

export type Picked = { files: PreparedFile[]; problems: string[] };

const sizeOf = (uri: string) => {
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
};

/**
 * Turns one picked asset into a file that can upload, or throws a message to show the person. With `still`, a video
 * or GIF is turned into a plain photo (its first frame) instead.
 */
async function prepare(asset: PickedAsset, still = false): Promise<PreparedFile> {
  if (!still && isVideo(asset)) {
    const durationMs = Math.round(asset.duration ?? 0);
    const byteSize = asset.fileSize ?? sizeOf(asset.uri);
    // A video with no readable length can't be checked against the 30 second limit.
    const problem = durationMs > 0 ? limitProblem({ byteSize, durationMs }) : UNREADABLE_PROBLEM;
    if (problem) throw new Error(problem);
    return { uri: asset.uri, contentType: 'video/mp4', byteSize, durationMs, width: asset.width, height: asset.height };
  }
  if (!still && isGif(asset)) {
    const byteSize = asset.fileSize ?? sizeOf(asset.uri);
    const problem = limitProblem({ byteSize, durationMs: null });
    if (problem) throw new Error(problem);
    return { uri: asset.uri, contentType: 'image/gif', byteSize, durationMs: null, width: asset.width, height: asset.height };
  }
  const context = ImageManipulator.manipulate(asset.uri);
  const resize = resizeFor(asset.width, asset.height);
  if (resize) context.resize(resize);
  const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  const byteSize = sizeOf(saved.uri);
  const problem = limitProblem({ byteSize, durationMs: null });
  if (problem) throw new Error(problem);
  return { uri: saved.uri, contentType: 'image/jpeg', byteSize, durationMs: null, width: saved.width, height: saved.height };
}

/**
 * Opens the system photo picker for up to `slots` photos or videos. Photos are shrunk and re-encoded as JPEG,
 * GIFs are kept as they are, and videos are exported as H.264 so they upload as MP4. Anything that can't be sent
 * comes back as a message instead of a file. With `stills`, only photos can be chosen.
 */
export async function pickFiles(slots: number, { stills = false } = {}): Promise<Picked> {
  if (slots <= 0) return { files: [], problems: [] };
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: stills ? ['images'] : ['images', 'videos'],
    allowsMultipleSelection: true,
    selectionLimit: slots,
    orderedSelection: true,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_960x540,
    quality: 1,
  });
  return prepareAll(result, slots);
}

/** Opens the photo picker for one still photo, shrunk and re-encoded as JPEG, for a cover. Nothing comes back when the person changes their mind. */
export async function pickPhoto(): Promise<Picked> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  return prepareAll(result, 1, true);
}

/** Prepares what the picker or camera returned, collecting what can't be sent as messages. */
async function prepareAll(result: ImagePicker.ImagePickerResult, slots: number, still = false): Promise<Picked> {
  if (result.canceled) return { files: [], problems: [] };
  const files: PreparedFile[] = [];
  const problems: string[] = [];
  for (const asset of result.assets.slice(0, slots)) {
    try {
      files.push(await prepare(asset, still));
    } catch (error) {
      problems.push(error instanceof Error && error.message ? error.message : UNREADABLE_PROBLEM);
    }
  }
  return { files, problems };
}

/** Opens the camera for one photo, shrunk and re-encoded like a picked one. Throws when the camera can't be used. */
export async function takePhoto(): Promise<Picked> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('Camera access was not granted.');
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  return prepareAll(result, 1);
}
