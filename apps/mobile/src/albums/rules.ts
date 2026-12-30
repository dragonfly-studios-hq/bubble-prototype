import type { AlbumCard, AlbumFile, EventDetail, EventSummary } from '@bubble/shared';

import { listNames } from '@/hosting/rules';
import { describeAttachments, isVideoFile } from '@/media/rules';

export const FRONT = 5;
export const ALBUM_MAX = 200;
export const PER_ADD = 20;
/** How many photos the info page shows. */
export const SHARED_SHOWN = 9;

/** The most recent photos from a bubble's nights, each with the night it belongs to. Videos are left out. */
export function sharedPhotos(albums: AlbumCard[], limit = SHARED_SHOWN): { path: string; eventId: string; title: string }[] {
  const newest = [...albums].sort((a, b) => b.at.localeCompare(a.at));
  const out: { path: string; eventId: string; title: string }[] = [];
  for (const card of newest) {
    for (const file of card.front) {
      if (isVideoFile(file)) continue;
      if (out.length < limit) out.push({ path: file.path, eventId: card.eventId, title: card.title });
    }
  }
  return out;
}

/** How many can be chosen at once. */
export const albumSlots = (used: number) => Math.min(PER_ADD, Math.max(0, ALBUM_MAX - used));

/** "12 photos and 2 videos from 4 people" */
export function fillLine(card: Pick<AlbumCard, 'photos' | 'videos' | 'people' | 'mine'>): string {
  const files = [
    ...Array.from({ length: card.photos }, () => ({ contentType: 'image/jpeg' as const })),
    ...Array.from({ length: card.videos }, () => ({ contentType: 'video/mp4' as const })),
  ];
  if (files.length === 0) return 'No photos yet';
  const from = card.people > 1 ? ` from ${card.people} people` : card.mine > 0 ? ' from you' : '';
  return `${describeAttachments(files)}${from}`;
}

/** Whether a plan's album is open: it opens when the plan starts. */
export const hasStarted = (plan: Pick<EventSummary, 'status' | 'startsAt'>, now = Date.now()) => plan.status === 'confirmed' && plan.startsAt !== null && Date.parse(plan.startsAt) <= now;

const FRESH = 7 * 24 * 60 * 60 * 1000;
/** The album photos added now most likely belong in: the latest plan, if it was in the past week. */
export const freshAlbum = (albums: AlbumCard[], now = Date.now()) => albums.find((album) => Date.parse(album.at) <= now && Date.parse(album.at) > now - FRESH) ?? null;

export const nightLine = (at: string) => new Date(at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** Who still has photos on their phone, probably. */
export const waitLine = (names: string[]) => (names.length === 0 ? null : names.length > 3 ? `Still waiting on ${names.length} people’s photos.` : `Still waiting on ${listNames(names)}.`);

/** The front of an album made from a plan's own pictures, before anyone has opened it. */
export function cardOf(event: Pick<EventDetail, 'id' | 'bubbleId' | 'title' | 'startsAt' | 'createdAt' | 'attachments'>, userId: string): AlbumCard {
  const files = event.attachments;
  const videos = files.filter(isVideoFile);
  const photos = files.filter((file) => !isVideoFile(file));
  return {
    eventId: event.id,
    bubbleId: event.bubbleId,
    title: event.title,
    at: event.startsAt ?? event.createdAt,
    photos: photos.length,
    videos: videos.length,
    people: new Set(files.map((file) => file.ownerId)).size,
    mine: files.filter((file) => file.ownerId === userId).length,
    front: [...photos, ...videos].slice(0, FRONT),
  };
}

/** Everyone who added something, in the order they first did. */
export function peopleIn(files: AlbumFile[]) {
  const seen = new Map<string, AlbumFile['by']>();
  for (const file of files) if (!seen.has(file.by.userId)) seen.set(file.by.userId, file.by);
  return [...seen.values()];
}

/** Height for a width of one, kept to shapes that sit well beside each other. */
export const shapeOf = (file: Pick<AlbumFile, 'width' | 'height'>) => (file.width && file.height ? Math.min(1.5, Math.max(0.66, file.height / file.width)) : 1);

/** Two columns of about the same height, in order, each file going to the shorter one. */
export function columnsOf<T extends Pick<AlbumFile, 'width' | 'height'>>(files: T[]): [T[], T[]] {
  const columns: [T[], T[]] = [[], []];
  const tall = [0, 0];
  for (const file of files) {
    const at = tall[1]! < tall[0]! ? 1 : 0;
    columns[at].push(file);
    tall[at] = tall[at]! + shapeOf(file);
  }
  return columns;
}

/** Bubbles resting against each other, the first one biggest: the center and width of each, on a sheet 348 wide. */
const PILE = [
  { x: 174, y: 94, d: 156 },
  { x: 50, y: 78, d: 96 },
  { x: 296, y: 58, d: 100 },
  { x: 76, y: 153, d: 66 },
  { x: 276, y: 145, d: 70 },
] as const;

/** Where `count` bubbles go in a pile `width` wide, centered. */
export function pileOf(count: number, width: number) {
  const used = PILE.slice(0, Math.max(1, Math.min(count, PILE.length)));
  const scale = width / 348;
  const left = Math.min(...used.map((b) => b.x - b.d / 2));
  const right = Math.max(...used.map((b) => b.x + b.d / 2));
  const nudge = 174 - (left + right) / 2;
  return { height: 176 * scale, spots: used.map((b) => ({ left: (b.x - b.d / 2 + nudge) * scale, top: (b.y - b.d / 2 - 12) * scale, size: b.d * scale })) };
}
