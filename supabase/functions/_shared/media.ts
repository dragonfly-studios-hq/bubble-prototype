// Checks the bytes of an uploaded file against what the client declared. Plain TypeScript with no runtime
// APIs, so the same code runs in the Edge Function and in Vitest.

export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_MS = 30_000;
// Containers round durations slightly, so a video the picker trimmed to 30 s may report a few ms more.
const VIDEO_TOLERANCE_MS = 500;

export type Inspection = { ok: true; durationMs: number | null } | { ok: false; message: string };

const UNSUPPORTED = 'That file isn’t a supported photo or video. Choose a JPEG, PNG, WebP or GIF photo, or an MP4 video.';
const TOO_LARGE = 'That file is larger than 20 MB. Choose a smaller one.';
const TOO_LONG = 'That video is longer than 30 seconds. Choose a shorter one.';

const ascii = (bytes: Uint8Array, from: number, length: number) =>
  String.fromCharCode(...bytes.subarray(from, from + length));
const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((b, i) => bytes[i] === b);

function matchesImage(bytes: Uint8Array, type: string): boolean {
  switch (type) {
    case 'image/jpeg':
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/gif':
      return ['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6));
    case 'image/webp':
      return ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP';
    default:
      return false;
  }
}

// Brands a normalized MP4 may carry. QuickTime ("qt  ") and HEIF brands are rejected so the client retries.
const MP4_BRANDS = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ']);

/** Reads the movie header's duration by walking the top-level boxes. Returns null if there is none. */
export function mp4DurationMs(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const walk = (start: number, end: number, want: string, into: string | null): number | null => {
    let at = start;
    while (at + 8 <= end) {
      let size = view.getUint32(at);
      const type = ascii(bytes, at + 4, 4);
      let header = 8;
      if (size === 1) {
        if (at + 16 > end) return null;
        size = Number(view.getBigUint64(at + 8));
        header = 16;
      } else if (size === 0) {
        size = end - at;
      }
      if (size < header || at + size > end) return null;
      if (type === want) return at + header;
      if (into && type === into) {
        const inner = walk(at + header, at + size, want, null);
        if (inner !== null) return inner;
      }
      at += size;
    }
    return null;
  };
  const body = walk(0, bytes.length, 'mvhd', 'moov');
  if (body === null || body + 4 > bytes.length) return null;
  const version = bytes[body]!;
  let timescale: number;
  let duration: number;
  if (version === 1) {
    if (body + 32 > bytes.length) return null;
    timescale = view.getUint32(body + 20);
    duration = Number(view.getBigUint64(body + 24));
  } else {
    if (body + 20 > bytes.length) return null;
    timescale = view.getUint32(body + 12);
    duration = view.getUint32(body + 16);
  }
  if (timescale === 0) return null;
  return Math.round((duration * 1000) / timescale);
}

export function inspectMedia(bytes: Uint8Array, declaredType: string): Inspection {
  if (bytes.length === 0) return { ok: false, message: UNSUPPORTED };
  if (bytes.length > MAX_BYTES) return { ok: false, message: TOO_LARGE };
  if (declaredType !== 'video/mp4') {
    return matchesImage(bytes, declaredType) ? { ok: true, durationMs: null } : { ok: false, message: UNSUPPORTED };
  }
  if (ascii(bytes, 4, 4) !== 'ftyp' || !MP4_BRANDS.has(ascii(bytes, 8, 4))) return { ok: false, message: UNSUPPORTED };
  const durationMs = mp4DurationMs(bytes);
  if (durationMs === null || durationMs < 1) return { ok: false, message: UNSUPPORTED };
  if (durationMs > MAX_VIDEO_MS + VIDEO_TOLERANCE_MS) return { ok: false, message: TOO_LONG };
  return { ok: true, durationMs };
}
