// What a post is, worked out from its words alone, so it works offline and on posts written before this existed.
// The label on a post and the next steps offered while someone writes both come from here.
import { needsHand } from './read';

/** What could come next for the post. The composer shows them as chips, and nothing joins the post until tapped. */
export type Next = 'poll' | 'plan' | 'rate' | 'cover' | 'sticker';
export type Kind = 'plain' | 'moment' | 'major' | 'question' | 'poll' | 'action' | 'celebrate' | 'support';
/** What to look up for a cover: the music, movie, show, book or podcast in the words. */
export type Media = 'music' | 'movie' | 'show' | 'book' | 'podcast';

export type Flavor = {
  kind: Kind;
  /** An SF Symbol. */
  icon: string;
  label: string;
  /** The label sits on `wash`, and both stay the same in light and dark. */
  ink: string;
  wash: string;
  /** What they did, for a post about doing something, as it was said. */
  verb?: string;
  /** What it was done to: the book, the song, the place. */
  subject?: string;
  media?: Media;
  /** A question asks for somewhere to go or something to try, so answers can come with a rating. */
  asksRec?: boolean;
  /** For a celebration: the stickers that fit it. */
  stickers?: string[];
  next: Next[];
};

const look = (ink: string, wash: string) => ({ ink, wash });
const LOOKS = {
  plain: look('#635b6b', '#ece8f0'),
  moment: look('#a85b00', '#ffeec2'),
  major: look('#c2410c', '#ffe1cf'),
  question: look('#6d3fd6', '#e9e0ff'),
  poll: look('#0b7a8a', '#d2f3f5'),
  celebrate: look('#be1f63', '#ffdcec'),
  support: look('#237a3b', '#d9f5df'),
  read: look('#1c64c9', '#d9e8ff'),
  music: look('#b01e7f', '#ffdcf3'),
  food: look('#c2410c', '#ffe6d1'),
  go: look('#0b7f63', '#d0f5e8'),
  screen: look('#7a3fd6', '#eadfff'),
  make: look('#9a5a00', '#ffeec2'),
  play: look('#1e7a9a', '#d6f1fb'),
};

const PETS: [RegExp, string][] = [
  [/\b(cats?|kittens?|kitty|kitties)\b/i, 'cat.fill'],
  [/\b(dogs?|puppy|puppies|pups?)\b/i, 'dog.fill'],
  [/\b(birds?|parrots?|budgie)\b/i, 'bird.fill'],
  [/\b(fish|goldfish)\b/i, 'fish.fill'],
  [/\b(bunny|bunnies|rabbits?|hamsters?|guinea pigs?|horses?|turtles?|lizards?)\b/i, 'pawprint.fill'],
];

const OCCASIONS: { words: RegExp; label: string; stickers: string[] }[] = [
  { words: /\bhappy (birthday|bday|b-day)|\bhbd\b|\bbirthday\b/i, label: 'Birthday', stickers: ['🎂', '🎈', '🥳', '🎁'] },
  { words: /\bhappy halloween\b|\bhalloween\b/i, label: 'Halloween', stickers: ['🎃', '👻', '🦇', '🕸️'] },
  { words: /\b(merry christmas|happy holidays|christmas)\b/i, label: 'Holidays', stickers: ['🎄', '⛄', '🎁', '✨'] },
  { words: /\bhappy (new year|diwali|thanksgiving|easter|hanukkah|eid|lunar new year|valentine'?s)\b/i, label: 'Holiday', stickers: ['🎆', '🪔', '🦃', '💝'] },
  { words: /\bhappy (anniversary|mother'?s day|father'?s day)\b|\banniversary\b/i, label: 'Anniversary', stickers: ['💞', '🥂', '🌹', '💐'] },
  { words: /\b(congrats|congratulations|well done|so proud|proud of you)\b/i, label: 'Congrats', stickers: ['🎉', '👏', '🍾', '🌟'] },
];

const SOCIAL = /\b(who(?:'s| is)? (wants?|is (in|down|free|coming|up for))|anyone (want|wanna|down|free|up for|coming|keen|interested)|wanna|want to (go|come|join|grab|get)|down to|who(?:'s| is) in|let'?s)\b/i;
const REC_ASK = /\b(best|good|great|nice|decent|recommend(ation)?s?|recs?|suggestions?|where (to|can|should|do)|place (to|for)|somewhere)\b/i;
const OPENERS = /^(who|what|whats|what's|where|when|which|how|why|anyone|does anyone|do you|did anyone|can|could|should|is there|are there|any)\b/i;

const MAJOR = [
  /\b(i'?m|i am|we'?re|we are|i|we)\s+(am\s+|are\s+)?(moving|relocating|engaged|getting (married|engaged|divorced)|pregnant|expecting|having a (baby|boy|girl)|quitting|retiring|leaving|graduating|buying a (house|home)|starting (a |my )?(new )?(job|company|business))\b/i,
  /\b(we |i )?(got|are) (married|engaged|pregnant)\b|\b(i|we) (got|landed|accepted) (a |an |the |my )?(new )?(job|offer|promotion|place|apartment|house|home)\b|\bnew job\b|\bgot promoted\b|\b(i|we) (bought|adopted) (a |an |the |our )/i,
  /\b(it'?s a (boy|girl)|passed away|just graduated|i graduated|moved to)\b/i,
];

type Doing = { words: RegExp; look: { ink: string; wash: string }; icon: string; media?: Media; rate?: boolean };
const DOING: Doing[] = [
  { words: /\b(read|reading|finished reading|just read)\b/i, look: LOOKS.read, icon: 'book.fill', media: 'book', rate: true },
  { words: /\b(listened to|listening to|listened|listening)\b/i, look: LOOKS.music, icon: 'music.note', media: 'music', rate: true },
  { words: /\b(watched|watching|rewatched|binged|binging|saw)\b/i, look: LOOKS.screen, icon: 'film.fill', media: 'movie', rate: true },
  { words: /\b(ate|eating|tried|trying|tasted|had dinner|had lunch|had brunch|devoured)\b/i, look: LOOKS.food, icon: 'fork.knife', rate: true },
  { words: /\b(cooked|baked|made|brewed|grilled)\b/i, look: LOOKS.make, icon: 'frying.pan.fill', rate: false },
  { words: /\b(played|playing|beat)\b/i, look: LOOKS.play, icon: 'gamecontroller.fill', rate: true },
  { words: /\b(visited|visiting|stayed at|stayed in)\b/i, look: LOOKS.go, icon: 'mappin.and.ellipse', rate: true },
  { words: /\b(hiked|hiking|ran|running|biked|cycled|swam|surfed|skied|climbed)\b/i, look: LOOKS.go, icon: 'figure.hiking', rate: false },
  { words: /\b(going|heading|headed|gonna go|went|driving|flying|flew|drove)\b/i, look: LOOKS.go, icon: 'figure.walk', rate: false },
  { words: /\b(bought|buying|ordered|got (a|an|the|some|my) (new )?)\b/i, look: LOOKS.make, icon: 'bag.fill', rate: true },
  { words: /\b(learned|learning|started|building|built|painted|drew|wrote|writing)\b/i, look: LOOKS.make, icon: 'hammer.fill', rate: false },
];

const WHEN = /\b((on|this|next|coming) (mon|tues|wednes|thurs|fri|satur|sun)(day)?|tomorrow|tonight|this weekend|next week|later today|this evening)\b/i;
const GOING = /\b(going|heading|headed|gonna go|planning|will be|i'?ll be|we'?ll be)\b/i;
const GENERIC = /(^|\s)(book|books|movie|film|show|series|song|album|podcast|thing|place|one|it|restaurant|spot|food|meal)$/i;
const STOP = /[.!?,;:\n]|\s(on|at|with|because|but|and|for|in|last|this|next|today|tonight|tomorrow|yesterday|after|before|while|which|that|so)\s/i;

const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const title = (phrase: string) => (phrase === phrase.toLowerCase() ? phrase.split(' ').map(cap).join(' ') : phrase);

/** What they did it to: a title in quotes, or the words after the verb, as long as they name something in particular. */
function subjectOf(text: string, after: string): string {
  const quoted = /["“]([^"”]{2,60})["”]/.exec(text);
  if (quoted) return quoted[1]!.trim();
  const rest = after.replace(/^\s*(to|the|a|an|my|some|this|that|another|our|into)\s+/i, '').replace(/^(the|a|an|my|some)\s+/i, '');
  const end = STOP.exec(rest);
  const phrase = (end ? rest.slice(0, end.index) : rest).trim();
  return phrase.length < 2 || phrase.split(/\s+/).length > 6 || GENERIC.test(phrase) ? '' : title(phrase);
}

const flavor = (kind: Kind, icon: string, label: string, more: Partial<Flavor> = {}, tone: { ink: string; wash: string } = LOOKS[kind === 'action' ? 'go' : kind]): Flavor => ({ kind, icon, label, ...tone, next: [], ...more });

/** Reads what a post is from its words, and how many photos came with it. */
export function flavorOf(text: string, photos = 0): Flavor {
  const words = text.replace(/[‘’]/g, "'").trim();
  if (!words) return photos > 0 ? flavor('moment', 'photo.fill', 'Moment') : flavor('plain', 'text.bubble.fill', 'Update');

  const occasion = OCCASIONS.find((o) => o.words.test(words));
  if (occasion && !words.includes('?')) return flavor('celebrate', 'party.popper.fill', occasion.label, { stickers: occasion.stickers, next: ['sticker'] });

  if (needsHand(words) || /\b(need (a hand|help)|could use a hand|help me (move|out|carry))\b/i.test(words)) return flavor('support', 'hand.raised.fill', 'Needs a hand', { next: ['plan'] });

  const bare = words.replace(/[!.\s]+$/, '');
  if (/^(best|top \d*|favou?rite|vote|poll|ranking)\b/i.test(bare) && !bare.endsWith('?')) return flavor('poll', 'chart.bar.fill', 'Poll', { next: ['poll'] });

  if (words.endsWith('?') || OPENERS.test(words)) {
    const social = SOCIAL.test(words);
    const asksRec = !social && REC_ASK.test(words);
    return flavor('question', 'questionmark.bubble.fill', 'Question', { asksRec, next: social ? ['poll', 'plan'] : asksRec ? ['poll'] : ['poll', 'plan'] });
  }

  if (MAJOR.some((m) => m.test(words))) return flavor('major', 'sparkles', 'Major life update');

  const pet = PETS.find(([re]) => re.test(words));
  if (pet) return flavor('moment', pet[1], 'Moment');

  for (const doing of DOING) {
    const match = doing.words.exec(words);
    if (!match) continue;
    const verb = match[0].replace(/^(just |finished |been )/i, '').trim();
    const subject = subjectOf(words, words.slice(match.index + match[0].length));
    const soon = WHEN.test(words) || (GOING.test(words) && doing.icon === 'figure.walk');
    const next: Next[] = [];
    if (doing.rate) next.push('rate');
    if (doing.media) next.push('cover');
    if (soon || doing.icon === 'figure.walk') next.push('plan');
    return flavor('action', doing.icon, cap(verb.split(' ')[0]!), { verb, subject, media: doing.media, next }, doing.look);
  }

  return photos > 0 ? flavor('moment', 'photo.fill', 'Moment') : flavor('plain', 'text.bubble.fill', 'Update');
}

/** The pieces a celebration can wear when it has no photo: a color and a few stickers, named so they can be stored as a word. */
export const COVERS: Record<string, { label: string; wash: string; ink: string; emoji: string }> = {
  confetti: { label: 'Confetti', wash: '#ffe4f1', ink: '#a31558', emoji: '🎉' },
  balloons: { label: 'Balloons', wash: '#dbeafe', ink: '#1d4ed8', emoji: '🎈' },
  pumpkin: { label: 'Pumpkin', wash: '#ffe2c6', ink: '#b45309', emoji: '🎃' },
  sparkle: { label: 'Sparkle', wash: '#ece4ff', ink: '#5b21b6', emoji: '✨' },
  hearts: { label: 'Hearts', wash: '#ffdde4', ink: '#be123c', emoji: '💗' },
  sunny: { label: 'Sunny', wash: '#fff3bf', ink: '#92400e', emoji: '🌞' },
};
export const coverFor = (name?: string) => (name ? COVERS[name] : undefined);

/** The cover a celebration starts with. */
export function coverNamed(label: string): string {
  return label === 'Halloween' ? 'pumpkin' : label === 'Birthday' ? 'balloons' : label === 'Anniversary' ? 'hearts' : label === 'Holidays' || label === 'Holiday' ? 'sparkle' : 'confetti';
}
