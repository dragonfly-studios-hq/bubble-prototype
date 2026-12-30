// Simple word rules standing in for the smart reading. They run on the phone the moment somebody stops typing, and only
// ever offer: nothing here is added to a post until the person taps it. When in doubt they offer nothing.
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

const DAYWORD = /\b(tonight|tomorrow|this weekend|next week|(mon|tues|wednes|thurs|fri|satur|sun)days?)\b/i;
const INVITING = /\b(who.?s (in|up|down|coming)|who wants|anyone (up|down|want)|let.?s|lets|come over|at mine|at my place|join me|wanna|want to)\b/i;
const CLOCK = /\b(at|around|@)\s*\d{1,2}\b|\b\d{1,2}\s*(am|pm)\b/i;
const planned = (text: string) => (DAYWORD.test(text) && (INVITING.test(text) || CLOCK.test(text))) || (INVITING.test(text) && CLOCK.test(text));

const LIKED = /\b(so good|amazing|loved|best|incredible|delicious|underrated|overrated|worth it|obsessed|cried|terrible|awful|boring|great)\b/i;
/** Not a time to be asked how many bubbles. */
const HARD = /\b(died|dies|dying|passed away|funeral|hospital|cancer|miscarr\w*|broke up|break ?up|divorc\w*|accident|laid off|fired|rip|surgery)\b/i;

const TRIED = /\b(?:(re)?watched|(?:finally|just) (?:saw|watched|read|tried)|saw|finished (?:reading|watching)|i read|been reading|been watching|tried|ate at|(?:dinner|lunch|brunch|breakfast|drinks) at|went to|been to|visited|listened to|binged|recommend)\s+/i;
/** "Is Dune worth it", "How was Dune", "Has anyone been to Lucali". */
const WONDERED = /\b(?:(?:has|have) (?:anyone|anybody|you guys|any of you) (?:ever )?(?:been to|tried|seen|read|watched)|how (?:is|was)|worth (?:seeing|watching|reading|trying))\s+|^(?:is|was)\s+(?=.+\b(?:good|worth|any good|overrated)\b)/i;
/** What often comes after those words and is nothing to rate. */
const NOTHING = /^(?:my|your|his|her|our|their|you|him|them|me|us|it|that|this|these|those|there|to|about|someone|somebody|something|anything|nothing|everyone|everybody|people|some|a|an|another|bed|sleep|work|school|class|church|court|jail|therapy|college|home|mom|mum|dad|grandma|grandpa|the (?:gym|doctors?|dentist|store|shops?|bank|office|airport|hospital|er|vet|mall|bathroom|news|game|police|wrong|same|whole|other|rest|kids?|guys?|girls?|sun(?:rise|set)?|line|email|message|text))\b/i;
const ENDS = /[\n.!?;:,]|\s(?:and|but|because|so|it|its|it’s|it's|is|was|with|for|then|worth|any good|good|before|after|until|when|while|like|or|if|at|from|in theaters?|all (?:day|night|week|weekend)|on (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|the)|this|last|yesterday|today|tonight|again|finally|twice|once|yet|already|lately|recently|earlier|now)(?=\s|$|[.!?,])/i;
const SMALL = /^(?:a|an|and|at|by|for|from|in|of|on|or|the|to|with)$/i;
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Words typed without capitals get them. Anything typed with some is left alone. */
const titled = (text: string) => (/\p{Lu}/u.test(text) ? text : text.split(' ').map((word, i) => (i > 0 && SMALL.test(word) ? word : upper(word))).join(' '));

/** The part of the sentence that names something, where it starts, and what to call it. */
export type Spot = { name: string; said: string; at: number };
export function spotIn(text: string, people: string[] = []): Spot | null {
  const quoted = text.match(/[“"]([^”"]{2,60})[”"]/);
  if (quoted) return { name: titled(quoted[1]!), said: quoted[1]!, at: quoted.index! + 1 };
  const from = text.match(TRIED) ?? text.match(WONDERED);
  if (!from) return null;
  let at = from.index! + from[0].length;
  const kind = text.slice(at).match(/^the (?:movie|film|book|show|album|restaurant|new)\s+/i);
  if (kind) at += kind[0].length;
  const said = text.slice(at).split(ENDS)[0]!.trimEnd();
  if (said.length < 2 || said.length > 60 || said.split(' ').length > 8 || NOTHING.test(said)) return null;
  // "Tried calling" is no dish.
  if (/tried\s+$/i.test(from[0]) && /^\w+ing\b/i.test(said)) return null;
  if (people.some((name) => bare(said).replace(/s$/, '') === bare(name).split(' ')[0]!.replace(/s$/, ''))) return null;
  // People are seen far more often than films are.
  if (/^saw\s/i.test(from[0]) && !LIKED.test(text) && !/\b(movie|film|theaters?|cinema)\b/i.test(text)) return null;
  return { name: titled(said), said, at };
}

/** What kind of thing it is, when the words say. */
function kindOf(text: string, have: string[]): Sort | null {
  const verb = (text.match(TRIED) ?? text.match(WONDERED))?.[0] ?? '';
  const seen = /\b(saw|seen|seeing|watch\w*)\b/i.test(verb);
  const sort = (name: string) => SORTS.find((s) => s.list === name)!;
  if (/binged/i.test(verb) || (seen && sort('Shows').words.test(text))) return sort('Shows');
  if (seen) return sort('Movies');
  if (/\bread/i.test(verb)) return sort('Books');
  if (/listened/i.test(verb)) return sort('Music');
  if (/\b(ate|dinner|lunch|brunch|breakfast|drinks)\b/i.test(verb)) return sort('Places to eat');
  const said = SORTS.find((s) => s.words.test(text));
  if (said) return said;
  // Somewhere they went and came back from the same day is nearly always somewhere to eat, if this bubble keeps a list of those.
  const food = have.some((list) => sorted(list)?.list === 'Places to eat');
  return food && (/tried/i.test(verb) || (/went to/i.test(verb) && /\b(today|tonight|last night|yesterday)\b/i.test(text))) ? sort('Places to eat') : null;
}

/** Which of the bubble's lists it fits, or names for a new one. Both can come up empty, and then the person says. */
export function listFor(text: string, have: string[]): { list: string; names: string[] } {
  const sort = kindOf(text, have);
  const list = sort && (have.find((name) => sorted(name) === sort) ?? have.find((name) => sort.words.test(name)));
  if (list) return { list, names: [] };
  return { list: '', names: sort ? sort.names : /\b(went to|been to|visited)\b/i.test(text) ? ['Places to eat', 'Places we’ve been'] : [] };
}
/** A list the bubble already has that a new name comes close to. */
export const nearly = (name: string, have: string[]) => {
  const stem = (text: string) => bare(text).replace(/[^\p{L}\p{N}]+/gu, '').replace(/s$/, '');
  if (!stem(name) || have.some((list) => stem(list) === stem(name) && list === name)) return undefined;
  return have.find((list) => stem(list) === stem(name)) ?? have.find((list) => sorted(name) && sorted(list) === sorted(name));
};

const ASKS = /\b(does any(one|body)|do any of you|any(one|body) (have|know|got|free|selling|able|been|tried)|can (any(one|body)|some(one|body))|looking for|need (help|a hand|some(one|body)|recs|recommendations|to borrow)|any (recs|recommendations|suggestions|tips|advice|ideas)|where (can|should|do) (i|we)|help me)\b/i;
const IDLE = /\b(guess what|you know what|you know|right|huh|really|why me|isn.?t it|can you believe (it|this|that))\?+\s*$/i;
const HELP = /\b(borrow|lend|spare|need (help|a hand|some(one|body))|can (any(one|body)|some(one|body))|any(one|body) (have|got|free|able|selling|around)|(give|get) (me|us) a (ride|hand|lift)|help me)\b/i;
export const asking = (text: string) => (ASKS.test(text) || /\?\s*$/.test(text)) && !IDLE.test(text);
/** Whether what they ask takes a hand, or only an answer. */
export const needsHand = (text: string) => HELP.test(text) && !/\b(recs|recommendations|suggestions|tips|advice|ideas)\b/i.test(text);

export type Offer = 'rate' | 'ask' | 'plan';
/** What to offer for these words, likeliest first. Never more than two. */
export function read<T extends { title: string }>(text: string, items: T[], people: string[] = []): { offers: Offer[]; spot: Spot | null } {
  const item = known(text, items);
  const at = item ? text.toLowerCase().indexOf(item.title.toLowerCase()) : -1;
  const spot = HARD.test(text) ? null : item && at >= 0 ? { name: item.title, said: text.slice(at, at + item.title.length), at } : spotIn(text, people);
  const past = TRIED.test(text) && !!spot;
  if (planned(text) && !past) return { offers: ['plan'], spot: null };
  const ask = asking(text);
  return { offers: [...(ask ? ['ask' as const] : []), ...(spot ? ['rate' as const] : [])], spot };
}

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
