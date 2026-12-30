// TRIAL: one bubble's posts, lists and lore, saved on this phone only.
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { addDays, toDateString } from '@/events/rules';
import { castVote, type PollOption } from './poll';
import { planPolls, type Slot } from './plan';
import { bare } from './read';
import { withReaction, type Reacts } from './react';

export const PEOPLE = ['Mira', 'Dev', 'Zoe', 'Theo', 'Kabir'] as const;
export const ME = 'You';
export type Reply = { id: string; by: string; text: string };
export type Post = { id: string; kind: 'tea' | 'rec' | 'plan' | 'album' | 'poll'; by: string; at: number; title: string; body: string; photos: string[]; replies: Reply[]; loves: string[]; reacts: Reacts; /** The answers on a poll. Its question is the title. */ options?: PollOption[]; /** One to five, only on tea that recommends something. */ stars?: number; /** An activity key, so the card can wear its icon. */ activity?: string; itemId?: string; albumId?: string; date?: string; time?: string; place?: string; /** A look ("look:table") or the id of a photo. */ cover?: string; /** Other times and places still being voted on. */ slots?: Slot[]; places?: string[]; /** Hours before the plan to remind everyone. */ remind?: number; going: string[]; unsure: string[] };
export type Rating = { by: string; n: number; text: string };
export type Item = { id: string; list: string; title: string; photo?: string; by: string; ratings: Rating[]; want: string[] };
export type Photo = { id: string; src: string; by: string };
export type Album = { id: string; title: string; at: number; photos: Photo[]; planId?: string };
export type Line = { id: string; text: string; by: string | null; story: string; at: number };
export type Data = { posts: Post[]; items: Item[]; albums: Album[]; lines: Line[] };

const DAY = 86_400_000;
let count = 0;
export const newId = () => `${Date.now().toString(36)}${(count++).toString(36)}`;
const post = (p: Partial<Post> & Pick<Post, 'id' | 'kind' | 'by' | 'at' | 'title'>): Post => ({ body: '', photos: [], replies: [], loves: [], reacts: {}, going: [], unsure: [], ...p });
const said = (...all: [string, string][]): Reply[] => all.map(([by, text], i) => ({ id: `r${i}`, by, text }));
const rated = (...all: [string, number, string?][]): Rating[] => all.map(([by, n, text = '']) => ({ by, n, text }));
const album = (id: string, title: string, at: number, photos: [string, string][]): Album => ({ id, title, at, photos: photos.map(([src, by], i) => ({ id: `${id}${i}`, src, by })) });

function examples(): Data {
  const now = Date.now();
  const today = new Date(now);
  const friday = addDays(toDateString(today), (5 - today.getDay() + 7) % 7 || 7);
  const item = (id: string, list: string, title: string, by: string, ratings: Rating[], photo?: string): Item => ({ id, list, title, by, ratings, photo, want: [] });
  return {
    posts: [
      post({ id: 'dumplings', kind: 'plan', by: 'Dev', at: now - 5 * 3_600_000, title: 'Dumplings at Dev’s', body: 'Bring whatever you want to drink.', date: friday, time: '20:00', place: 'Dev’s place', going: ['Dev', 'Mira', 'Zoe', 'Kabir'] }),
      post({ id: 'job', kind: 'tea', by: 'Mira', at: now - 20 * 60_000, title: 'I got the job!!', body: 'Start in February. Drinks are on me until then.', loves: ['Dev', 'Zoe', 'Theo', 'Kabir'], replies: said(['Dev', 'KNEW IT'], ['Zoe', 'crying at my desk'], ['Theo', 'first round is yours then']) }),
      post({ id: 'falls', kind: 'rec', by: 'Theo', at: now - 3 * 3_600_000, title: 'Skógafoss, Iceland', body: 'You will get soaked. Bring a second pair of socks and go early.', photos: ['falls'], itemId: 'i-falls', replies: said(['Zoe', 'ok booking flights']) }),
      post({ id: 'bangs', kind: 'tea', by: 'Zoe', at: now - 6 * 3_600_000, title: 'I cut my own bangs', loves: ['Mira'], replies: said(['Mira', 'photo. now.']) }),
      post({ id: 'sur-post', kind: 'album', by: 'Kabir', at: now - DAY, title: 'Big Sur', albumId: 'sur' }),
      post({ id: 'keys', kind: 'tea', by: 'Dev', at: now - 1.1 * DAY, title: 'My landlord is getting married in our living room', body: 'He asked very nicely. I said yes before I understood the question.', loves: ['Mira', 'Zoe'], replies: said(['Kabir', 'are we invited'], ['Mira', 'WHAT']) }),
      post({ id: 'lives', kind: 'rec', by: 'Zoe', at: now - 1.3 * DAY, title: 'Past Lives', body: 'Cried on the train home. Watch it with someone you like.', itemId: 'i-lives' }),
    ],
    items: [
      item('i-lives', 'Movies', 'Past Lives', 'Zoe', rated(['Zoe', 9, 'Cried on the train home.'], ['Dev', 9.5, 'Ok, you were right.'], ['Mira', 9.5], ['Kabir', 8.5, 'Slow, but the ending.'])),
      item('i-days', 'Movies', 'Perfect Days', 'Kabir', rated(['Kabir', 9], ['Mira', 8.5])),
      item('i-sun', 'Movies', 'Aftersun', 'Zoe', rated(['Zoe', 8.5])),
      item('i-noodle', 'Places to eat', 'The noodle place on 6th', 'Dev', rated(['Dev', 9.5, 'Get the cold ones.'], ['Zoe', 9.5], ['Theo', 9])),
      item('i-tia', 'Places to eat', 'Tía Carmen', 'Dev', rated(['Dev', 8.5], ['Theo', 8.5])),
      item('i-gold', 'Places to eat', 'Golden Bakery', 'Mira', rated(['Mira', 8])),
      item('i-falls', 'Trips', 'Skógafoss, Iceland', 'Theo', rated(['Theo', 9.5, 'You will get soaked.']), 'falls'),
      item('i-sur', 'Trips', 'Big Sur', 'Kabir', rated(['Kabir', 9.5], ['Mira', 9], ['Zoe', 9.5]), 's2'),
      item('i-dune', 'Trips', 'The dunes at sunrise', 'Mira', rated(['Mira', 8.5]), 'dune'),
    ],
    albums: [
      album('sur', 'Big Sur', now - 8 * DAY, [['s2', 'Kabir'], ['s5', 'Mira'], ['s1', 'Kabir'], ['s6', 'Zoe'], ['s4', 'Theo'], ['s11', 'Mira'], ['s3', 'Dev']]),
      album('boat', 'The boat day', now - 126 * DAY, [['s10', 'Theo'], ['s8', 'Mira'], ['s9', 'Dev'], ['s7', 'Zoe']]),
    ],
    lines: [
      { id: 'l1', text: 'I’ll be there in five.', by: 'Dev', story: 'Arrived 94 minutes later', at: now - 3 * DAY },
      { id: 'l2', text: 'The Lisbon incident', by: null, story: 'We do not discuss the karaoke machine', at: now - 40 * DAY },
    ],
  };
}

const EMPTY: Data = { posts: [], items: [], albums: [], lines: [] };
const loaded = new Map<string, Data>();
const listeners = new Set<() => void>();
const fileOf = (room: string) => new File(Paths.document, `trial-${room}.json`);

function read(room: string): Data {
  const have = loaded.get(room);
  if (have) return have;
  let data: Data;
  try {
    const file = fileOf(room);
    data = file.exists ? (JSON.parse(file.textSync()) as Data) : examples();
    // Posts saved before reactions existed have none.
    data = { ...data, posts: data.posts.map((p) => ({ ...p, reacts: p.reacts ?? {} })) };
  } catch {
    data = examples();
  }
  loaded.set(room, data);
  return data;
}

export function change(room: string, edit: (data: Data) => Data) {
  const next = edit(read(room));
  loaded.set(room, next);
  listeners.forEach((run) => run());
  try {
    fileOf(room).writeSync(JSON.stringify(next));
  } catch {
    Alert.alert('That wasn’t saved', 'It will be gone when you close the app.');
  }
}
export const startEmpty = (room: string) => change(room, () => EMPTY);
export const bringBack = (room: string) => change(room, () => examples());

const listen = (run: () => void) => {
  listeners.add(run);
  return () => void listeners.delete(run);
};
export const useData = (room: string) => useSyncExternalStore(listen, () => read(room));

const swap = <T extends { id: string }>(all: T[], id: string, edit: (one: T) => T) => all.map((one) => (one.id === id ? edit(one) : one));
export const editPost = (room: string, id: string, edit: (p: Post) => Post) => change(room, (d) => ({ ...d, posts: swap(d.posts, id, edit) }));
export const editItem = (room: string, id: string, edit: (i: Item) => Item) => change(room, (d) => ({ ...d, items: swap(d.items, id, edit) }));
export const toggle = (all: string[], on = !all.includes(ME)) => [...all.filter((name) => name !== ME), ...(on ? [ME] : [])];
export const rate = (item: Item, n: number, text: string): Item => ({ ...item, want: toggle(item.want, false), ratings: [...item.ratings.filter((r) => r.by !== ME), { by: ME, n, text }] });
export const react = (room: string, id: string, key: string, on: boolean) => editPost(room, id, (p) => ({ ...p, reacts: withReaction(p.reacts, key, ME, on) }));
export const say = (room: string, id: string, text: string) => editPost(room, id, (p) => ({ ...p, replies: [...p.replies, { id: newId(), by: ME, text }] }));
export const removePost = (room: string, id: string) =>
  change(room, (d) => {
    const gone = d.posts.find((p) => p.id === id);
    // A thing only you put on a list leaves with your post. Once others have rated it, it is the group's.
    const item = d.items.find((i) => i.id === gone?.itemId);
    const alone = item && item.by === ME && item.ratings.every((r) => r.by === ME);
    return { ...d, posts: d.posts.filter((p) => p.id !== id), items: alone ? d.items.filter((i) => i.id !== item.id) : d.items };
  });
export const keepLine = (room: string, line: Omit<Line, 'id' | 'at'>) => change(room, (d) => ({ ...d, lines: [{ ...line, id: newId(), at: Date.now() }, ...d.lines] }));

/** Asks the bubble a question. The answers are already cleaned (see `cleanOptions`). */
export const publishPoll = (room: string, question: string, answers: string[]) =>
  change(room, (d) => ({ ...d, posts: [post({ id: newId(), kind: 'poll', by: ME, at: Date.now(), title: question.trim(), options: answers.map((text) => ({ id: newId(), text, votes: [] })) }), ...d.posts] }));
export const vote = (room: string, id: string, optionId: string) => editPost(room, id, (p) => ({ ...p, options: castVote(p.options ?? [], ME, optionId) }));

export type NewPlan = { title: string; notes: string; cover?: string; slots: Slot[]; places: string[]; remind?: number };
/** Posts a plan. With more than one time or place it also asks the group, since those are still open. */
export function publishPlan(room: string, input: NewPlan) {
  const [first] = input.slots;
  if (!first) return;
  const many = input.slots.length > 1;
  const open = input.places.length > 1;
  const polls = planPolls(input.title, input.slots, input.places).map((q) => post({ id: newId(), kind: 'poll', by: ME, at: Date.now(), title: q.question, options: q.answers.map((text) => ({ id: newId(), text, votes: [] })) }));
  const plan = post({
    id: newId(), kind: 'plan', by: ME, at: Date.now(), title: input.title, body: input.notes.trim(),
    date: first.date, time: first.time, place: open ? '' : input.places[0] ?? '', going: [ME],
    ...(input.cover ? { cover: input.cover } : {}), ...(many ? { slots: input.slots } : {}), ...(open ? { places: input.places } : {}), ...(input.remind ? { remind: input.remind } : {}),
  });
  change(room, (d) => ({ ...d, posts: [...polls, plan, ...d.posts] }));
}

type NewPost = { kind: 'tea' | 'rec' | 'plan'; title: string; body: string; photos: string[]; list: string; rating: number; stars?: number; activity?: string; date: string; time: string; place: string };
/** Posts it, and files a rec under its list. Something already on that list gets your rating instead of a second entry. */
export function publish(room: string, input: NewPost) {
  change(room, (d) => {
    const base = post({ id: newId(), kind: input.kind, by: ME, at: Date.now(), title: input.title, body: input.body, photos: input.photos });
    if (input.kind === 'plan') return { ...d, posts: [{ ...base, date: input.date, time: input.time, place: input.place, going: [ME] }, ...d.posts] };
    if (input.kind === 'tea') return { ...d, posts: [{ ...base, ...(input.stars ? { stars: input.stars } : {}), ...(input.activity ? { activity: input.activity } : {}) }, ...d.posts] };
    const same = (a: string, b: string) => bare(a) === bare(b);
    const known = d.items.find((i) => same(i.list, input.list) && same(i.title, input.title));
    const item = rate(known ?? { id: newId(), list: input.list, title: input.title, by: ME, ratings: [], want: [] }, input.rating, input.body);
    const filed = { ...item, photo: item.photo ?? input.photos[0] };
    return { ...d, posts: [{ ...base, title: filed.title, itemId: filed.id }, ...d.posts], items: known ? swap(d.items, known.id, () => filed) : [...d.items, filed] };
  });
}

/** The album of a plan, or a new one with a name. */
export function openAlbum(room: string, title: string, planId?: string, at = Date.now()): string {
  const have = planId ? read(room).albums.find((a) => a.planId === planId) : undefined;
  if (have) return have.id;
  const id = newId();
  change(room, (d) => ({ ...d, albums: [{ id, title, at, photos: [], planId }, ...d.albums] }));
  return id;
}
/** Adds photos, and says so once a day in the feed rather than once a photo. */
export function addPhotos(room: string, albumId: string, sources: string[]) {
  if (sources.length === 0) return;
  change(room, (d) => {
    const album = d.albums.find((a) => a.id === albumId);
    const recent = d.posts.some((p) => p.albumId === albumId && p.by === ME && Date.now() - p.at < DAY);
    const news = album && !recent ? [post({ id: newId(), kind: 'album', by: ME, at: Date.now(), title: album.title, albumId })] : [];
    return { ...d, posts: [...news, ...d.posts], albums: swap(d.albums, albumId, (a) => ({ ...a, photos: [...a.photos, ...sources.map((src) => ({ id: newId(), src, by: ME }))] })) };
  });
}
export const removePhoto = (room: string, albumId: string, photoId: string) => change(room, (d) => ({ ...d, albums: swap(d.albums, albumId, (a) => ({ ...a, photos: a.photos.filter((p) => p.id !== photoId) })) }));

/** The phone's own photo picker. Copies are kept, since the picker's files are cleaned up by the system. */
export async function choosePhotos(limit = 0): Promise<string[]> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: limit, orderedSelection: true, quality: 0.8 });
    if (result.canceled) return [];
    return result.assets.map((asset) => {
      const kept = new File(Paths.document, `trial-${newId()}.${asset.uri.split('.').pop() ?? 'jpg'}`);
      new File(asset.uri).copySync(kept);
      return kept.uri;
    });
  } catch {
    Alert.alert('We couldn’t open your photos', 'Check that bubbled can use them in Settings.');
    return [];
  }
}

export const scoreOf = (item: Item) => (item.ratings.length === 0 ? null : item.ratings.reduce((sum, r) => sum + r.n, 0) / item.ratings.length);
export const ranked = (items: Item[], list: string) => items.filter((i) => i.list === list).sort((a, b) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0));
export const names = (all: string[]) => {
  const mine = [...all].sort((a, b) => Number(b === ME) - Number(a === ME));
  return mine.length > 3 ? `${mine.slice(0, 2).join(', ')} and ${mine.length - 2} more` : mine.length > 1 ? `${mine.slice(0, -1).join(', ')} and ${mine.at(-1)}` : (mine[0] ?? '');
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
    all.forEach((name) => tally.set(name, (tally.get(name) ?? 0) + 1));
    return [...tally].sort((a, b) => b[1] - a[1])[0];
  };
  const taste = top(d.items.flatMap((i) => i.ratings.filter((r) => r.by !== i.by).map(() => i.by)));
  const quoted = top(d.lines.flatMap((l) => (l.by ? [l.by] : [])));
  const camera = top(d.albums.flatMap((a) => a.photos.map((p) => p.by)));
  const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  return [
    ...(taste ? [{ name: 'Taste Maker', who: taste[0], why: `${times(taste[1], 'rating')} on their recs` }] : []),
    ...(quoted ? [{ name: 'Most Quoted', who: quoted[0], why: `${times(quoted[1], 'line')} in Lore` }] : []),
    ...(camera ? [{ name: 'The Camera', who: camera[0], why: times(camera[1], 'photo') }] : []),
  ];
}
