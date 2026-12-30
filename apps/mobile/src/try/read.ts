// TRIAL: simple word rules standing in for the smart sorting. They only fill in fields the person can change.
export type Kind = 'tea' | 'rec' | 'plan';

const DAYWORD = /\b(tonight|tomorrow|this weekend|next week|(mon|tues|wednes|thurs|fri|satur|sun)days?)\b/i;
const ASKING = /\b(who.?s (in|up|down|coming)|who wants|anyone (up|down|want)|let.?s|lets|come over|at mine|at my place|join me|wanna|want to)\b/i;
const CLOCK = /\b(at|around|@)\s*\d{1,2}\b|\b\d{1,2}\s*(am|pm)\b/i;
type Sort = { list: string; icon: string; done: string; words: RegExp };
const SORTS: Sort[] = [
  { list: 'Movies', icon: 'film', done: 'I’ve seen it', words: /\b(movie|film|cinema|documentary|watched|rewatched|watch|saw)\b/i },
  { list: 'Shows', icon: 'tv', done: 'I’ve seen it', words: /\b(show|series|season|episodes?|binged|binging)\b/i },
  { list: 'Books', icon: 'book.closed', done: 'I’ve read it', words: /\b(book|novel|read|reading|author)\b/i },
  { list: 'Music', icon: 'music.note', done: 'I’ve heard it', words: /\b(album|song|band|listened|listening|playlist|podcast)\b/i },
  { list: 'Places to eat', icon: 'fork.knife', done: 'I’ve been', words: /\b(ate|eat|eating|dinner|lunch|brunch|restaurant|cafe|café|coffee|bakery|noodles?|pizza|ramen|tacos?|sushi|bar|food|dumplings?|burger)\b/i },
  { list: 'Trips', icon: 'mountain.2', done: 'I’ve been', words: /\b(trips?|hike|hiked|beach|waterfall|island|hotel|airbnb|camp|visited|travel(ed|led)?|park|museum|went to|been to)\b/i },
  { list: 'Doctors', icon: 'cross.case', done: 'We’ve been', words: /\b(doctor|dr\.?|pediatrician|dentist|physio|clinic|vet)\b/i },
  { list: 'Babysitters', icon: 'figure.and.child.holdinghands', done: 'We’ve used them', words: /\b(babysitter|nanny|sitter)\b/i },
  { list: 'Gear', icon: 'bag', done: 'I have it', words: /\b(boots|shoes|jacket|bought|gadget|headphones|racket|gear)\b/i },
];
export const sortOf = (list: string): Pick<Sort, 'icon' | 'done'> => SORTS.find((s) => s.list.toLowerCase() === list.toLowerCase()) ?? SORTS.find((s) => s.words.test(list)) ?? { icon: 'square.stack', done: 'I’ve tried it' };

const LIKED = /\b(recommend|must (see|watch|read|try|go)|go (see|watch|read|try)|you (have|need|all need) to (see|watch|read|try|go)|so good|amazing|loved|best|incredible|delicious|underrated|worth it|obsessed|skip it|overrated)\b/i;
const TRIED = /\b(?:re)?(?:watched|saw|read|finished|tried|ate at|eating at|dinner at|lunch at|brunch at|went to|been to|visited|listened to|binged|bought|recommend|watch|try|go to|go see|go watch|check out)\s+/i;

export function kindOf(text: string): Kind {
  if ((DAYWORD.test(text) && (ASKING.test(text) || CLOCK.test(text))) || (ASKING.test(text) && CLOCK.test(text))) return 'plan';
  if (LIKED.test(text) && (TRIED.test(text) || SORTS.some((s) => s.words.test(text)))) return 'rec';
  if (/\b(re)?(watched|binged|tried|ate at|read|recommend)\b/i.test(text)) return 'rec';
  return 'tea';
}

/** The same words whatever the capitals and accents: "tia carmen" is "Tía Carmen". */
export const bare = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, '').toLowerCase().trim();
/** Something already on a list that these words name. */
export const known = <T extends { title: string }>(text: string, items: T[]) => items.find((item) => bare(item.title).length > 3 && ` ${bare(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${bare(item.title).replace(/[^\p{L}\p{N}]+/gu, ' ')} `));

/** The list it belongs in: one the bubble already has when it fits, or the usual one for its kind. Empty when it can't tell, so the person picks. */
export function listOf(text: string, have: string[]): string {
  const named = have.find((list) => text.toLowerCase().includes(list.toLowerCase().replace(/s$/, '')));
  return named ?? SORTS.find((s) => s.words.test(text))?.list ?? '';
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const FILLER = /^(?:(?:so|ok|okay|guys|omg|um|well|and|but|also|hey|like|finally|honestly|btw|update|you|have|need|all|to|please|just)\b[\s,]*)+/i;

/** What the rec is about: the words after "watched", "went to" and so on. */
export function thingIn(text: string): string {
  const quoted = text.match(/[“"]([^”"]{2,60})[”"]/)?.[1];
  if (quoted) return quoted;
  const from = text.match(TRIED);
  const rest = from ? text.slice(from.index! + from[0].length) : text.replace(FILLER, '');
  const cut = rest
    .split(/[\n.!?;:]|,\s|\s(?:and|but|because|so|it|its|it’s|it's|is|was|last|yesterday|today|tonight|this|with|for|on (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|the))\s/i)[0]!
    .replace(/^(?:the (?:movie|film|book|show|album)|a|an|this|that)\s+/i, '')
    .trim();
  return cut.length < 2 ? '' : upper(cut.slice(0, 60)).replace(/\s(\p{Ll})(?=\p{Ll}{2})/gu, (_, letter: string) => ` ${from && !/\b(place|spot|one)\b/i.test(cut) ? letter.toUpperCase() : letter}`);
}

/** Up to three headlines, taken from their own words. The loudest part comes first. */
export function headlines(text: string): string[] {
  const parts = text
    .split(/(?<=[.!?])\s+|\n+|,\s+|\s+(?:and|but|so)\s+(?=(?:i|we|they|he|she|my|it)\b)/i)
    .map((part) => upper(part.replace(FILLER, '').replace(/[.,;:]+$/, '').trim()))
    .filter((part) => part.length > 3 && part.length <= 60);
  const weight = (part: string) => (part.includes('!') ? 3 : 0) + (/^(i|we|my|i’m|i'm)\b/i.test(part) ? 1 : 0);
  return [...new Set(parts)].map((part, i) => ({ part, i })).sort((a, b) => weight(b.part) - weight(a.part) || a.i - b.i).slice(0, 3).map(({ part }) => part);
}

/** What goes on the tea card from the two boxes: the title if there is one, otherwise the loudest line of the words. Null when both are empty. */
export function teaFields(title: string, text: string): { title: string; body: string } | null {
  const words = text.trim();
  const head = title.trim();
  if (head) return { title: head, body: words };
  if (!words) return null;
  if (words.length <= 60) return { title: words, body: '' };
  const loud = headlines(words)[0];
  if (loud) return { title: loud, body: words };
  const cut = words.slice(0, 60).replace(/\s+\S*$/, '');
  return { title: `${cut || words.slice(0, 60)}…`, body: words };
}
