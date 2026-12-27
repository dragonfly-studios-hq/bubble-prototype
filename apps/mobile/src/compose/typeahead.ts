import { schemas, type TitleLink } from '@bubble/shared';

/** What a title is about to become: the words at its end that a suggestion could finish or replace. */
export type Trigger =
  | { kind: 'verb'; start: number; end: number; options: string[] }
  | { kind: 'book' | 'place' | 'mention'; start: number; from: number; end: number; query: string };

export type Suggestion = {
  key: string;
  label: string;
  detail?: string;
  /** The words that replace the fragment, and the link they carry (books and places). */
  text: string;
  link?: TitleLink;
};

type Verb = { base: string; ing: string; past: string; part?: string };

const VERBS: Verb[] = [
  { base: 'read', ing: 'reading', past: 'read' },
  { base: 'run', ing: 'running', past: 'ran', part: 'run' },
  { base: 'eat', ing: 'eating', past: 'ate', part: 'eaten' },
  { base: 'go', ing: 'going', past: 'went', part: 'gone' },
  { base: 'see', ing: 'seeing', past: 'saw', part: 'seen' },
  { base: 'watch', ing: 'watching', past: 'watched' },
  { base: 'listen', ing: 'listening', past: 'listened' },
  { base: 'play', ing: 'playing', past: 'played' },
  { base: 'try', ing: 'trying', past: 'tried' },
  { base: 'hike', ing: 'hiking', past: 'hiked' },
  { base: 'make', ing: 'making', past: 'made' },
  { base: 'cook', ing: 'cooking', past: 'cooked' },
  { base: 'bake', ing: 'baking', past: 'baked' },
  { base: 'buy', ing: 'buying', past: 'bought' },
  { base: 'visit', ing: 'visiting', past: 'visited' },
  { base: 'finish', ing: 'finishing', past: 'finished' },
  { base: 'start', ing: 'starting', past: 'started' },
  { base: 'learn', ing: 'learning', past: 'learned' },
  { base: 'attend', ing: 'attending', past: 'attended' },
  { base: 'join', ing: 'joining', past: 'joined' },
  { base: 'host', ing: 'hosting', past: 'hosted' },
  { base: 'climb', ing: 'climbing', past: 'climbed' },
  { base: 'cycle', ing: 'cycling', past: 'cycled' },
  { base: 'walk', ing: 'walking', past: 'walked' },
  { base: 'swim', ing: 'swimming', past: 'swam', part: 'swum' },
  { base: 'meet', ing: 'meeting', past: 'met' },
  { base: 'book', ing: 'booking', past: 'booked' },
  { base: 'paint', ing: 'painting', past: 'painted' },
  { base: 'build', ing: 'building', past: 'built' },
  { base: 'write', ing: 'writing', past: 'wrote', part: 'written' },
  { base: 'take', ing: 'taking', past: 'took', part: 'taken' },
  { base: 'find', ing: 'finding', past: 'found' },
  { base: 'win', ing: 'winning', past: 'won' },
  { base: 'adopt', ing: 'adopting', past: 'adopted' },
  { base: 'move', ing: 'moving', past: 'moved' },
  { base: 'celebrate', ing: 'celebrating', past: 'celebrated' },
  { base: 'taste', ing: 'tasting', past: 'tasted' },
  { base: 'explore', ing: 'exploring', past: 'explored' },
  { base: 'volunteer', ing: 'volunteering', past: 'volunteered' },
  { base: 'train', ing: 'training', past: 'trained' },
  { base: 'look', ing: 'looking', past: 'looked' },
];

const ADVERBS = '(?:just|finally|recently|also|really|then)';
// "I", "we", "I'm", "I've", then any "am", "have" or adverbs, at the start of a sentence.
const LEAD = new RegExp(`(?:^|[.!?]\\s+)(?:i|we)(?:['’](?:m|ve|re))?\\s+(?:(?:am|are|have|${ADVERBS})\\s+)*$`, 'i');
const PROGRESSIVE = new RegExp(`(?:\\b(?:am|are)|['’](?:m|re))\\s+(?:${ADVERBS}\\s+)*$`, 'i');
const PERFECT = new RegExp(`(?:\\bhave|['’]ve)\\s+(?:${ADVERBS}\\s+)*$`, 'i');

const BOOK = /\b((?:read(?:ing)?|rereading|finished(?: reading)?|started(?: reading)?|(?:listening|listened) to)\s+)((?:the|a|an)\s+)?/gi;
const PLACE = /\b((?:at|in|near|to)\s+)((?:the)\s+)?/gi;
// Where a place name ends and the rest of the sentence starts.
const PLACE_END = /\s+(?:on|with|and|for|because|but|then|after|before|yesterday|today|tonight|this|last|every|while|since)\b/i;
// Words after "in" or "at" that name a time or a state of affairs, not somewhere you can find on a map.
const NOT_A_PLACE =
  /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december|today|tomorrow|tonight|yesterday|home|work|school|time|first|last|a|an|my|our|end|morning|evening|afternoon|night|weekend|summer|winter|spring|love|touch|person|general|total|least|most)\b/i;
const MIN_QUERY = 3;
const MAX_QUERY = 60;
// "@" at the start of a word, then up to three words of a name. A space after the name ends it, like the other triggers.
const MENTION = /(?:^|\s)@([^\s@!?,;:()"]*(?: [^\s@!?,;:()"]+){0,2})$/;

const lastMatch = (pattern: RegExp, text: string) => {
  let found: RegExpExecArray | null = null;
  for (const match of text.matchAll(pattern)) found = match as RegExpExecArray;
  return found;
};

function verbTrigger(title: string): Trigger | null {
  const fragment = /[A-Za-z]{2,}$/.exec(title);
  if (!fragment) return null;
  const before = title.slice(0, fragment.index);
  if (!LEAD.test(before)) return null;
  const word = fragment[0].toLowerCase();
  const form = (verb: Verb) => (PROGRESSIVE.test(before) ? verb.ing : PERFECT.test(before) ? (verb.part ?? verb.past) : verb.past);
  const options = VERBS.map(form).filter((option, i, all) => option.startsWith(word) && option !== word && all.indexOf(option) === i);
  return options.length > 0 ? { kind: 'verb', start: fragment.index, end: title.length, options: options.slice(0, 4) } : null;
}

function subjectTrigger(title: string, kind: 'book' | 'place'): Trigger | null {
  const lead = lastMatch(kind === 'book' ? BOOK : PLACE, title);
  if (!lead) return null;
  // The replaced words start at the article, if any: "the park" becomes "Dolores Park", not "the Dolores Park".
  const start = lead.index + lead[1]!.length;
  const from = start + (lead[2]?.length ?? 0);
  let query = title.slice(from).trimEnd();
  if (kind === 'place') query = query.split(PLACE_END)[0]!;
  query = query.trimEnd();
  // Punctuation means the sentence moved on, so there is no name being typed.
  if (query.length < MIN_QUERY || query.length > MAX_QUERY || /[.,!?;:]/.test(query)) return null;
  if (kind === 'place' && NOT_A_PLACE.test(query)) return null;
  return { kind, start, from, end: from + query.length, query };
}

function mentionTrigger(title: string): Trigger | null {
  const found = MENTION.exec(title);
  if (!found) return null;
  const start = title.length - found[1]!.length - 1;
  return { kind: 'mention', start, from: start, end: title.length, query: found[1]! };
}

/**
 * What, if anything, the end of the title could be completed with. Only the last few words are looked at, since that
 * is where the member is typing. A linked name already in the title is left alone, and so is a full set of links.
 */
export function findTrigger(title: string, links: TitleLink[]): Trigger | null {
  if (/\s$/.test(title)) return null;
  const candidates = [verbTrigger(title)];
  if (links.length < schemas.TITLE_LINKS_MAX) candidates.push(subjectTrigger(title, 'book'), subjectTrigger(title, 'place'), mentionTrigger(title));
  const found = candidates
    .filter((trigger): trigger is Trigger => trigger !== null)
    .filter((trigger) => trigger.kind === 'verb' || !links.some((link) => title.startsWith(link.text, trigger.from)))
    .sort((a, b) => b.start - a.start)[0];
  return found ?? null;
}

/** The title with the suggestion in place of the words it completes, and the links to keep. */
export function applySuggestion(
  title: string,
  trigger: Trigger,
  suggestion: Suggestion,
  links: TitleLink[],
): { title: string; links: TitleLink[] } {
  let end = trigger.end;
  if (trigger.kind === 'book' || trigger.kind === 'place') {
    // A book or place picked from "Dune and loved it" replaces "Dune", not the rest of the sentence.
    if (trigger.query.toLowerCase().startsWith(suggestion.text.toLowerCase())) end = trigger.from + suggestion.text.length;
  }
  const next = `${title.slice(0, trigger.start)}${suggestion.text}${title.slice(end)}`;
  const kept = suggestion.link ? links.filter((link) => link.text !== suggestion.link!.text) : links;
  return { title: next, links: suggestion.link ? [...kept, suggestion.link] : kept };
}

/** Suggestions for finishing a verb, which need no lookup. */
export function verbSuggestions(trigger: Trigger): Suggestion[] {
  return trigger.kind === 'verb'
    ? trigger.options.map((option) => ({ key: `verb:${option}`, label: option, text: `${option} ` }))
    : [];
}

export type Person = { userId: string; displayName: string };

/** Up to four people whose name (or any word in it) starts with what follows the "@", leaving out people already tagged. */
export function mentionSuggestions(trigger: Trigger, people: Person[], links: TitleLink[]): Suggestion[] {
  if (trigger.kind !== 'mention') return [];
  const query = trigger.query.toLowerCase();
  const tagged = new Set(links.flatMap((link) => (link.kind === 'member' ? [link.userId] : [])));
  return people
    .filter((person) => !tagged.has(person.userId))
    .filter((person) => {
      const name = person.displayName.toLowerCase();
      return name.startsWith(query) || name.includes(` ${query}`);
    })
    .slice(0, 4)
    .map((person) => ({
      key: `member:${person.userId}`,
      label: person.displayName,
      text: `@${person.displayName} `,
      link: { kind: 'member', text: `@${person.displayName}`, userId: person.userId },
    }));
}
