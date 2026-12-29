import { toBubbleError, type Attachment, type Front } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { deviceTimeZone } from '@/events/rules';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';
import type { PreparedFile } from '@/media/rules';
import { uploadAll } from './upload';

/** People are ids everywhere here, except you: whoever is signed in is always ME, so screens can just compare. */
export const ME = 'me';
export type Reply = { id: string; by: string; text: string };
export type Post = {
  id: string; kind: 'tea' | 'rec' | 'plan' | 'album'; by: string; at: number; title: string; body: string; photos: string[]; replies: Reply[]; loves: string[]; canRemove: boolean;
  itemId?: string; albumId?: string; eventId?: string; date?: string; time?: string; place?: string; going: string[]; unsure: string[];
};
export type Rating = { by: string; n: number; text: string };
export type Item = { id: string; list: string; title: string; photo?: string; by: string | null; ratings: Rating[]; want: string[] };
export type Photo = Attachment & { by: string; at: number };
export type Album = { id: string; title: string; at: number; canRename: boolean; photos: Photo[] };
export type Line = { id: string; text: string; by: string | null; story: string; at: number; canRemove: boolean };
export type Data = { posts: Post[]; items: Item[]; albums: Album[]; lines: Line[]; members: string[] };

const EMPTY: Data = { posts: [], items: [], albums: [], lines: [], members: [] };
type Slot = { data: Data | null; problem: string | null; /** Goes up whenever something here is sent, so an older read never undoes it. */ stamp: number; waiting: number; tail: Promise<unknown> };
type View = { data: Data; status: 'loading' | 'ready' | 'error'; problem: string | null };

let myId = '';
const people = new Map<string, string>();
const slots = new Map<string, Slot>();
const views = new Map<string, View>();
const listeners = new Set<() => void>();
const START: View = { data: EMPTY, status: 'loading', problem: null };

/** Nothing read by one person is ever shown to the next one who signs in on this phone. */
function signedInAs(id: string) {
  if (id === myId) return;
  myId = id;
  people.clear();
  slots.clear();
  views.clear();
}
const slotOf = (room: string): Slot => {
  const have = slots.get(room) ?? { data: null, problem: null, stamp: 0, waiting: 0, tail: Promise.resolve() };
  slots.set(room, have);
  return have;
};
function tell(room: string) {
  const { data, problem } = slotOf(room);
  views.set(room, { data: data ?? EMPTY, status: data ? 'ready' : problem ? 'error' : 'loading', problem });
  listeners.forEach((run) => run());
}

export const mine = (id: string) => (id === myId ? ME : id);
/** What to call someone. */
export const nameOf = (id: string) => (id === ME ? 'You' : (people.get(id) ?? 'Someone'));
/** The letter on their circle, and what gives it its color: the same for everyone looking, you included. */
export const faceOf = (id: string) => ({ name: people.get(id === ME ? myId : id) ?? '?', seed: id === ME ? myId : id });
export const meet = (all: { id: string; name: string }[]) => all.forEach((person) => people.set(person.id, person.name));

export function fromServer(front: Front): Data {
  const all = (ids: string[]) => ids.map(mine);
  const albums = front.albums.map((a) => ({ ...a, at: Date.parse(a.at), photos: a.photos.map((p) => ({ ...p, by: mine(p.by), at: Date.parse(p.at) })) }));
  return {
    members: front.people.filter((p) => p.here).map((p) => mine(p.id)).sort((a, b) => Number(b === ME) - Number(a === ME)),
    posts: [
      ...front.posts.map(({ plan, thingId, by, at, loves, replies, ...post }): Post => ({
        ...post, by: mine(by), at: Date.parse(at), loves: all(loves), replies: replies.map((r) => ({ ...r, by: mine(r.by) })), itemId: thingId ?? undefined,
        going: all(plan?.going ?? []), unsure: all(plan?.unsure ?? []), eventId: plan?.eventId, date: plan?.date, time: plan?.time, place: plan?.place,
      })),
      ...albums.flatMap(news),
    ],
    items: front.things.map(({ scores, wants, by, photo, ...thing }) => ({ ...thing, by: by && mine(by), photo: photo ?? undefined, ratings: scores.map((r) => ({ ...r, by: mine(r.by) })), want: all(wants) })),
    albums,
    lines: front.lines.map((l) => ({ ...l, by: l.by && mine(l.by), at: Date.parse(l.at) })),
  };
}

/** New photos show up in the feed once per person and day, not once a photo. */
function news(album: Album): Post[] {
  const days = new Map<string, Photo[]>();
  for (const photo of album.photos) {
    const key = `${album.id}:${photo.by}:${new Date(photo.at).toDateString()}`;
    days.set(key, [...(days.get(key) ?? []), photo]);
  }
  return [...days].map(([id, photos]) => ({
    id, kind: 'album', by: photos[0]!.by, at: Math.max(...photos.map((p) => p.at)), title: album.title, body: '', photos: stills(photos), replies: [], loves: [], going: [], unsure: [], canRemove: false, albumId: album.id,
  }));
}
export const stills = (photos: Photo[]) => photos.filter((p) => p.contentType !== 'video/mp4').map((p) => p.path);

export async function load(room: string) {
  const slot = slotOf(room);
  const { stamp } = slot;
  try {
    const front = await api.getFront(room);
    if (slots.get(room) !== slot || slot.waiting > 0 || slot.stamp !== stamp) return;
    meet(front.people);
    slot.data = fromServer(front);
    slot.problem = null;
  } catch (error) {
    if (slots.get(room) !== slot) return;
    const failure = toBubbleError(error);
    // Somebody who left, or was removed, stops seeing it. Any other trouble keeps what is on the screen.
    if (failure.code === 'not_found' || failure.code === 'forbidden') slot.data = null;
    slot.problem = failure.message;
  }
  tell(room);
}

const listen = (run: () => void) => {
  listeners.add(run);
  return () => void listeners.delete(run);
};
export const useData = (room: string) => useSyncExternalStore(listen, () => views.get(room) ?? START).data;

/** Reads the page, and again whenever something in the bubble changes or the screen comes back. */
export function useFront(room: string) {
  signedInAs(useAuth().session?.user.id ?? '');
  const refresh = useCallback(() => load(room), [room]);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useLive(['feed', 'events', 'list', 'lore', 'members'], () => void refresh(), room);
  const view = useSyncExternalStore(listen, () => views.get(room) ?? START);
  return { ...view, refresh };
}

/** Shows the change right away, sends it after whatever was sent before it, then reads the page again. Says so if it didn't go through. */
async function send(room: string, edit: ((data: Data) => Data) | null, work: () => Promise<unknown>): Promise<boolean> {
  const slot = slotOf(room);
  slot.stamp += 1;
  slot.waiting += 1;
  if (edit && slot.data) {
    slot.data = edit(slot.data);
    tell(room);
  }
  const turn = slot.tail.then(work);
  slot.tail = turn.catch(() => undefined);
  let ok = true;
  try {
    await turn;
  } catch (error) {
    ok = false;
    Alert.alert('That didn’t go through', toBubbleError(error).message);
  }
  slot.waiting -= 1;
  slot.stamp += 1;
  if (slot.waiting === 0) await load(room);
  return ok;
}

const swap = <T extends { id: string }>(all: T[], id: string, edit: (one: T) => T) => all.map((one) => (one.id === id ? edit(one) : one));
const toggle = (all: string[], on: boolean) => [...all.filter((id) => id !== ME), ...(on ? [ME] : [])];
const onPost = (id: string, edit: (p: Post) => Post) => (d: Data): Data => ({ ...d, posts: swap(d.posts, id, edit) });
const onItem = (id: string, edit: (i: Item) => Item) => (d: Data): Data => ({ ...d, items: swap(d.items, id, edit) });

export const heart = (room: string, post: Post) => {
  const on = !post.loves.includes(ME);
  return send(room, onPost(post.id, (p) => ({ ...p, loves: toggle(p.loves, on) })), () => api.setReaction({ postId: post.id }, 'love', on));
};
/** Tapping the answer you already gave takes it back. */
export const answer = (room: string, post: Post, key: 'going' | 'unsure') => {
  const on = !post[key].includes(ME);
  return send(room, onPost(post.id, (p) => ({ ...p, going: toggle(p.going, key === 'going' && on), unsure: toggle(p.unsure, key === 'unsure' && on) })), () =>
    api.setRsvp(post.eventId!, on ? (key === 'going' ? 'yes' : 'maybe') : null));
};
export const say = (room: string, id: string, text: string) => {
  const requestId = randomUUID();
  return send(room, onPost(id, (p) => ({ ...p, replies: [...p.replies, { id: requestId, by: ME, text }] })), () => api.addReply({ postId: id, body: text, requestId }));
};
export const removePost = (room: string, id: string) => send(room, (d) => ({ ...d, posts: d.posts.filter((p) => p.id !== id) }), () => api.deletePost(id));
export const want = (room: string, item: Item) => {
  const on = !item.want.includes(ME);
  return send(room, onItem(item.id, (i) => ({ ...i, want: toggle(i.want, on) })), () => api.wantThing(item.id, on));
};
export const rate = (room: string, id: string, n: number, text: string) =>
  send(room, onItem(id, (i) => ({ ...i, want: toggle(i.want, false), ratings: [...i.ratings.filter((r) => r.by !== ME), { by: ME, n, text }] })), () => api.scoreThing(id, n, text));
export const removeLine = (room: string, id: string) => send(room, (d) => ({ ...d, lines: d.lines.filter((l) => l.id !== id) }), () => api.removeLore(id));
export const removePhoto = (room: string, albumId: string, id: string) =>
  send(room, (d) => ({ ...d, albums: swap(d.albums, albumId, (a) => ({ ...a, photos: a.photos.filter((p) => p.id !== id) })) }), () => api.removeEventMedia(id));

/** An album is kept as a night, so its name is that night's title and everything else about it stays. */
export const renameAlbum = (room: string, id: string, title: string) =>
  send(room, (d) => ({ ...d, albums: swap(d.albums, id, (a) => ({ ...a, title })) }), async () => {
    const { note, locationKind, place, placeOpen, link, durationMinutes, localDate, localTime, version } = await api.getEvent(id);
    await api.editEvent({ eventId: id, title, note, locationKind, place, placeOpen, link, durationMinutes, date: localDate, time: localTime?.slice(0, 5), version });
  });

/** The same thing sent twice, after a bad connection say, is the server's cue to do it once. */
let last = { key: '', requestId: '' };
const requestFor = (what: unknown) => {
  const key = JSON.stringify(what);
  if (last.key !== key) last = { key, requestId: randomUUID() };
  return last.requestId;
};
const done = () => (last = { key: '', requestId: '' });

export const keepLine = async (room: string, line: { text: string; by: string | null; story: string }) => {
  await api.writeLore({ bubbleId: room, text: line.text, saidBy: line.by === ME ? myId : line.by, context: line.story, requestId: requestFor([room, line]) });
  done();
  await load(room);
};

export type NewPost = { kind: 'tea' | 'rec' | 'plan'; title: string; body: string; photos: PreparedFile[]; list: string; rating: number; date: string; time: string; place: string };
/** Sends a post, with its photos first. Throws when it doesn't go through, so the words stay on the screen to try again. */
export async function publish(room: string, input: NewPost) {
  const { kind, title, body } = input;
  if (kind === 'plan') {
    const { date, time, place } = input;
    const plan = await api.createEvent({
      bubbleId: room, title, note: body, locationKind: 'in_person', place: place || 'Place to be decided', timeZone: deviceTimeZone(), time, dates: [date], choices: [],
      requestId: requestFor([room, kind, title, body, date, time, place]),
    });
    done();
    // The plan is made either way; answering it again is one tap.
    await api.setRsvp(plan.id, 'yes').catch(() => undefined);
  } else {
    const mediaIds = await uploadAll(room, input.photos);
    const rec = kind === 'rec' ? { list: input.list, score: input.rating } : null;
    await api.postToFront({ bubbleId: room, headline: title, body, mediaIds, rec, requestId: requestFor([room, kind, title, body, mediaIds, rec]) });
    done();
  }
  await load(room);
}

export async function startAlbum(room: string, title: string): Promise<string | null> {
  let id: string | null = null;
  const requestId = randomUUID();
  await send(room, null, async () => {
    id = await api.startAlbum({ bubbleId: room, title, timeZone: deviceTimeZone(), requestId });
  });
  return id;
}

export const scoreOf = (item: Item) => (item.ratings.length === 0 ? null : item.ratings.reduce((sum, r) => sum + r.n, 0) / item.ratings.length);
export const scoreText = (item: Item) => scoreOf(item)?.toFixed(1) ?? '–';
export const ranked = (items: Item[], list: string) => items.filter((i) => i.list === list).sort((a, b) => (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1));
export const names = (ids: string[]) => {
  const all = [...ids].sort((a, b) => Number(b === ME) - Number(a === ME)).map(nameOf);
  return all.length > 3 ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} more` : all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : (all[0] ?? '');
};
export function ago(at: number): string {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return 'Now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 2880) return 'Yesterday';
  return new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Three titles the group earns by using the app: nobody votes, they move by themselves. */
export function titlesOf(d: Data): { name: string; who: string; why: string }[] {
  const top = (all: string[]) => {
    const tally = new Map<string, number>();
    all.forEach((id) => tally.set(id, (tally.get(id) ?? 0) + 1));
    return [...tally].sort((a, b) => b[1] - a[1])[0];
  };
  const taste = top(d.items.flatMap((i) => i.ratings.flatMap((r) => (i.by && r.by !== i.by ? [i.by] : []))));
  const quoted = top(d.lines.flatMap((l) => (l.by ? [l.by] : [])));
  const camera = top(d.albums.flatMap((a) => a.photos.map((p) => p.by)));
  const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  return [
    ...(taste ? [{ name: 'Taste Maker', who: taste[0], why: `${times(taste[1], 'rating')} on their recs` }] : []),
    ...(quoted ? [{ name: 'Most Quoted', who: quoted[0], why: `${times(quoted[1], 'line')} in Lore` }] : []),
    ...(camera ? [{ name: 'The Camera', who: camera[0], why: times(camera[1], 'photo') }] : []),
  ];
}
