import { describe, expect, it } from 'vitest';
import { MAX_BYTES, inspectMedia, mp4DurationMs } from '../../../supabase/functions/_shared/media';

// The same verifier runs inside the finish-upload Edge Function; these build the byte layouts it must judge.
const text = (value: string) => [...value].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const box = (type: string, ...parts: number[][]) => {
  const body = parts.flat();
  return [...u32(8 + body.length), ...text(type), ...body];
};

function mp4(options: { brand?: string; version?: 0 | 1; timescale?: number; duration?: number; moovFirst?: boolean } = {}) {
  const { brand = 'isom', version = 0, timescale = 1000, duration = 5000, moovFirst = false } = options;
  const ftyp = box('ftyp', text(brand), u32(0), text('isom'));
  const mvhd =
    version === 0
      ? box('mvhd', [0, 0, 0, 0], u32(0), u32(0), u32(timescale), u32(duration), new Array(80).fill(0))
      : box('mvhd', [1, 0, 0, 0], new Array(16).fill(0), u32(timescale), [0, 0, 0, 0], u32(duration), new Array(80).fill(0));
  const moov = box('moov', box('trak', new Array(8).fill(0)), mvhd);
  const mdat = box('mdat', new Array(16).fill(7));
  return Uint8Array.from(moovFirst ? [...moov, ...ftyp, ...mdat] : [...ftyp, ...moov, ...mdat]);
}

describe('image signatures', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const gif = Uint8Array.from(text('GIF89a....'));
  const webp = Uint8Array.from([...text('RIFF'), 1, 2, 3, 4, ...text('WEBPVP8 ')]);

  it('accepts each format only under its own type', () => {
    expect(inspectMedia(jpeg, 'image/jpeg')).toEqual({ ok: true, durationMs: null });
    expect(inspectMedia(png, 'image/png').ok).toBe(true);
    expect(inspectMedia(gif, 'image/gif').ok).toBe(true);
    expect(inspectMedia(webp, 'image/webp').ok).toBe(true);
    expect(inspectMedia(jpeg, 'image/png').ok).toBe(false);
    expect(inspectMedia(png, 'image/jpeg').ok).toBe(false);
    expect(inspectMedia(webp, 'image/gif').ok).toBe(false);
  });

  it('rejects empty, oversized and disguised files', () => {
    expect(inspectMedia(new Uint8Array(0), 'image/jpeg').ok).toBe(false);
    expect(inspectMedia(Uint8Array.from(text('<svg xmlns=...>')), 'image/png').ok).toBe(false);
    expect(inspectMedia(Uint8Array.from(text('#!/bin/sh')), 'image/jpeg').ok).toBe(false);
    const big = new Uint8Array(MAX_BYTES + 1);
    big.set(jpeg);
    expect(inspectMedia(big, 'image/jpeg')).toMatchObject({ ok: false, message: expect.stringContaining('20 MB') });
  });
});

describe('mp4 videos', () => {
  it('reads the duration from either header version and any timescale', () => {
    expect(mp4DurationMs(mp4())).toBe(5000);
    expect(mp4DurationMs(mp4({ version: 1 }))).toBe(5000);
    expect(mp4DurationMs(mp4({ timescale: 600, duration: 3000 }))).toBe(5000);
    expect(mp4DurationMs(mp4({ moovFirst: true }))).toBe(5000);
  });

  it('accepts videos up to 30 seconds, allowing container rounding', () => {
    expect(inspectMedia(mp4(), 'video/mp4')).toEqual({ ok: true, durationMs: 5000 });
    expect(inspectMedia(mp4({ duration: 30000 }), 'video/mp4').ok).toBe(true);
    expect(inspectMedia(mp4({ duration: 30400 }), 'video/mp4').ok).toBe(true);
    expect(inspectMedia(mp4({ duration: 30600 }), 'video/mp4')).toMatchObject({ ok: false, message: expect.stringContaining('30 seconds') });
  });

  it('rejects QuickTime, other containers and broken files so the client can retry', () => {
    expect(inspectMedia(mp4({ brand: 'qt  ' }), 'video/mp4').ok).toBe(false);
    expect(inspectMedia(mp4({ brand: 'heic' }), 'video/mp4').ok).toBe(false);
    expect(inspectMedia(mp4({ timescale: 0 }), 'video/mp4').ok).toBe(false);
    expect(inspectMedia(mp4({ duration: 0 }), 'video/mp4').ok).toBe(false);
    expect(inspectMedia(mp4().slice(0, 30), 'video/mp4').ok).toBe(false);
    expect(inspectMedia(Uint8Array.from(text('RIFF....AVI ')), 'video/mp4').ok).toBe(false);
    const noMovie = Uint8Array.from([...box('ftyp', text('isom'), u32(0)), ...box('mdat', [1, 2, 3])]);
    expect(inspectMedia(noMovie, 'video/mp4').ok).toBe(false);
  });

  it('never trusts an mp4 for an image type', () => {
    expect(inspectMedia(mp4(), 'image/jpeg').ok).toBe(false);
  });
});
