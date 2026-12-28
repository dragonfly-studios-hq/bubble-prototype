import type { UpdateType } from './kinds';

/**
 * Reads "I read harry potter book today" as a card: read, Harry Potter. It runs on the phone on every keystroke, so
 * nothing half-written goes anywhere. A language model reads the message again once the person asks for the card
 * (see `UpdateSheet`), and this is what they get when there isn't one.
 */
export type Draft = { type: UpdateType; title: string; body: string };

const VERBS: [RegExp, UpdateType][] = [
  [/^(?:finished reading|been reading|started reading|read)\s+/i, 'read'],
  [/^(?:finished watching|been watching|started watching|binged|watched)\s+/i, 'watched'],
  [/^saw\s+(?=.*\b(?:movie|film|show|musical|play)\b)/i, 'watched'],
  [/^saw\s+(?=.*\b(?:live|in concert|concert|gig)\b)/i, 'live_music'],
  [/^(?:went to see|went to)\s+(?=.*\b(?:concert|gig)\b)/i, 'live_music'],
  [/^(?:went (?:out )?to|visited|checked out|stopped by|got back from)\s+/i, 'went'],
  [/^(?:(?:had|ate|grabbed|got) (?:breakfast|brunch|lunch|dinner|drinks|food|coffee) (?:at|from))\s+/i, 'ate'],
  [/^(?:ate at|ate)\s+/i, 'ate'],
  [/^(?:cooked|baked|grilled|roasted)\s+/i, 'cooked'],
  [/^(?:made)\s+(?=.*\b(?:breakfast|brunch|lunch|dinner|pasta|soup|curry|bread|cake|cookies|pizza|pancakes|dumplings|noodles|rice|salad|tacos|biryani|ramen|stew|pie|sandwich|omelette?|chicken|paneer|risotto|lasagna)\b)/i, 'cooked'],
  [/^(?:made|built|painted|knitted|drew)\s+/i, 'made'],
  [/^(?:bought)\s+/i, 'bought'],
  [/^(?:listened to|been listening to)\s+/i, 'listened'],
  [/^(?:finished playing|been playing|played)\s+/i, 'played'],
  [/^(?:tried out|tried)\s+/i, 'tried'],
  [/^(?:hiked up|hiked)\s+/i, 'hiked'],
  [/^(?:ran)\s+(?=an?\b|the\b|\d|my\b)/i, 'ran'],
];

const LEAD = /^(?:(?:omg|ok|okay|so|hey|guys|hey guys|btw|finally|yay|also|well)[\s,!]+)*/i;
const WHO = /^(?:i|we)(?:['’]ve| have)?\s+(?:(?:just|finally|also|actually|recently)\s+)*/i;
const BARE = /^(?:just|finally)\s+/i;
// "I read that wrong", "I made it", "I went to bed": the verb is there but there is nothing to name.
const NOTHING = /^(?:it|that|this|these|those|you|your|u|him|her|them|us|me|sure|plans?|up|out|too|so|nothing|something|everything|to\b|about|calling|bed|sleep|work|class|school|the (?:bathroom|toilet|office|gym|store|doctor)|a (?:mistake|joke)|home)\b/i;
const WHEN = /[\s,]+(?:earlier |late )?(?:today|yesterday|tonight|last night|last week|last weekend|this morning|this afternoon|this evening|this week|this weekend|just now|recently|(?:on|last) (?:mon|tues|wednes|thurs|fri|satur|sun)day)\s*$/i;
const CUT = /\s*(?:[.!?;\n]+|,\s|\s[-–—]\s|\s(?=(?:and|but|because|cuz|cause|which|so)\s+(?:i|it|we|loved|liked|hated|was|its|it['’]s|enjoyed)\b)|\s(?=(?:it was|it['’]s|its|loved it|highly recommend|would recommend|because|but)\b))/i;
const KIND_WORD = /\s+(?:book|novel|movie|film|the book|the movie)$/i;
const SMALL = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);
/** Names are written in capitals; "sourdough bread" only needs its first. */
const NAMED = new Set<UpdateType>(['read', 'watched', 'went', 'listened', 'live_music', 'hiked']);

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function draftFrom(message: string): Draft | null {
  const text = message.trim().replace(LEAD, '');
  if (text.length > 600 || text.endsWith('?')) return null;
  const start = WHO.exec(text) ?? BARE.exec(text);
  if (!start) return null;
  const said = text.slice(start[0].length);
  for (const [verb, type] of VERBS) {
    const found = verb.exec(said);
    if (!found) continue;
    const rest = said.slice(found[0].length);
    if (NOTHING.test(rest)) return null;
    const cut = CUT.exec(rest);
    const named = cut ? rest.slice(0, cut.index) : rest;
    const after = cut ? rest.slice(cut.index + cut[0].length) : '';
    let title = named.trim().replace(WHEN, '').replace(/^(?:some|the (?:book|movie|film|show)|this (?:book|movie|film|place)(?: called)?)\s+/i, '');
    if (type !== 'made' && type !== 'bought') title = title.replace(KIND_WORD, '');
    if (type === 'cooked' || type === 'ate') title = title.replace(/^(?:an?|my|our)\s+/i, '');
    title = title.replace(/[\s,]+$/, '');
    if (title.length < 2 || title.length > 80) return null;
    // Only touch capitals the person didn't bother with.
    if (title === title.toLowerCase()) {
      title = NAMED.has(type)
        ? title.split(' ').map((word, index) => (index > 0 && SMALL.has(word) ? word : upper(word))).join(' ')
        : upper(title);
    }
    return { type, title, body: upper(after.trim().replace(/^(?:(?:and|but)\s+|so\s+(?=(?:i|it|we)\b))/i, '')) };
  }
  return null;
}
