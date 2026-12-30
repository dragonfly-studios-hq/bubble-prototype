// Small helpers for words. Working out what a post is about is the AI's job: see reading.ts.
type Sort = { list: string; icon: string; done: string; /** What a new list like it could be called, best first. */ names: string[]; words: RegExp };
const SORTS: Sort[] = [
  { list: 'Movies', icon: 'film', done: 'I’ve seen it', names: ['Movies & shows', 'Movie nights', 'Movies'], words: /\b(movies?|films?|cinema|documentar(y|ies)|theaters?|watched|rewatched|watching|saw)\b/i },
  { list: 'Shows', icon: 'tv', done: 'I’ve seen it', names: ['Movies & shows', 'Shows', 'What to binge'], words: /\b(shows?|series|seasons?|episodes?|binged|binging)\b/i },
  { list: 'Books', icon: 'book.closed', done: 'I’ve read it', names: ['Books', 'Bookshelf', 'Worth reading'], words: /\b(books?|bookshelf|novels?|read|reading|author)\b/i },
  { list: 'Music', icon: 'music.note', done: 'I’ve heard it', names: ['Music', 'On repeat', 'Albums'], words: /\b(music|albums?|songs?|bands?|listened|listening|playlists?|podcasts?|concerts?)\b/i },
  { list: 'Places to eat', icon: 'fork.knife', done: 'I’ve been', names: ['Food', 'Places to eat', 'Where to eat'], words: /\b(ate|eat|eating|dinner|lunch|brunch|breakfast|restaurants?|cafes?|cafés?|coffee|bakery|noodles?|pizza|ramen|tacos?|sushi|bars?|food|dumplings?|burgers?)\b/i },
  { list: 'Trips', icon: 'mountain.2', done: 'I’ve been', names: ['Trips', 'Places we’ve been', 'Weekends away'], words: /\b(trips?|hikes?|hiked|beach(es)?|waterfall|island|hotel|airbnb|camp|camping|travel(ed|led)?|park|museum)\b/i },
  { list: 'Doctors', icon: 'cross.case', done: 'We’ve been', names: ['Doctors', 'People we trust'], words: /\b(doctors?|dr\.?|pediatrician|dentists?|physio|clinic|vet)\b/i },
  { list: 'Babysitters', icon: 'figure.and.child.holdinghands', done: 'We’ve used them', names: ['Babysitters', 'People we trust'], words: /\b(babysitters?|nanny|sitters?)\b/i },
  { list: 'Gear', icon: 'bag', done: 'I have it', names: ['Gear', 'Worth buying'], words: /\b(boots|shoes|jacket|gadgets?|headphones|racket|gear)\b/i },
];
const sorted = (list: string) => SORTS.find((s) => [s.list, ...s.names].some((name) => name.toLowerCase() === list.toLowerCase())) ?? SORTS.find((s) => s.words.test(list));
export const sortOf = (list: string): Pick<Sort, 'icon' | 'done'> => sorted(list) ?? { icon: list ? 'square.stack' : 'star', done: 'I’ve tried it' };

/** The same words whatever the capitals and accents: "tia carmen" is "Tía Carmen". */
export const bare = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, '').toLowerCase().trim();
const spaced = (text: string) => ` ${bare(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** Something already rated here that these words name. */
export const known = <T extends { title: string }>(text: string, items: T[]) => items.find((item) => bare(item.title).length > 3 && spaced(text).includes(spaced(item.title)));

/** The part of the sentence that names something, where it starts, and what to call it. */
export type Spot = { name: string; said: string; at: number };
export type Offer = 'rate' | 'ask' | 'plan';
/** A list the bubble already has that a new name comes close to. */
export const nearly = (name: string, have: string[]) => {
  const stem = (text: string) => bare(text).replace(/[^\p{L}\p{N}]+/gu, '').replace(/s$/, '');
  if (!stem(name) || have.some((list) => stem(list) === stem(name) && list === name)) return undefined;
  return have.find((list) => stem(list) === stem(name)) ?? have.find((list) => sorted(name) && sorted(list) === sorted(name));
};

const HELP = /\b(borrow|lend|spare|need (help|a hand|some(one|body))|can (any(one|body)|some(one|body))|any(one|body) (have|got|free|able|selling|around)|(give|get) (me|us) a (ride|hand|lift)|help me)\b/i;
/** Whether what they ask takes a hand, or only an answer. */
export const needsHand = (text: string) => HELP.test(text) && !/\b(recs|recommendations|suggestions|tips|advice|ideas)\b/i.test(text);

const MOST = 120;
/** The first sentence is what goes up large, and the rest goes under it. Nothing is left out or reworded. */
export function split(text: string): { title: string; body: string } {
  const all = text.trim();
  const first = all.split(/\n/)[0]!;
  if (all.length <= MOST && first === all) return { title: all, body: '' };
  const stop = [...first.slice(0, MOST + 1).matchAll(/[.!?]+(?=\s)/g)].map((m) => m.index + m[0].length).find((end) => end > 12);
  const end = stop ?? (first.length <= MOST ? first.length : Math.max(first.lastIndexOf(' ', MOST - 1), 0) || MOST - 1);
  const cut = !stop && first.length > MOST;
  return { title: all.slice(0, end).trim() + (cut ? '…' : ''), body: (cut ? '…' : '') + all.slice(end).trim() };
}
