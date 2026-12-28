import type { PlanAutofill } from '@bubble/shared';

import { addDays, fromDateString } from './rules';

/**
 * Reads a plan's description on the phone: title ideas, and the day, time and place it names. The AI reading is better
 * and wins when it is set up; this keeps the form quick to fill in without it.
 */

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = `(?:${DAYS.join('|')})`;
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const CLOCK = '\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)|\\d{1,2}:\\d{2}|noon|midnight';

type Kind = { match: RegExp; name: string; fun: string };
const KINDS: Kind[] = [
  { match: /\bbrunch/i, name: 'Brunch', fun: 'Slow morning' },
  { match: /\bbreakfast/i, name: 'Breakfast', fun: 'Early table' },
  { match: /\blunch/i, name: 'Lunch', fun: 'Long lunch' },
  { match: /\b(dinner|supper)/i, name: 'Dinner', fun: 'Come hungry' },
  { match: /\bpotluck/i, name: 'Potluck', fun: 'Bring a dish' },
  { match: /\b(bbq|barbecue|cookout)/i, name: 'Barbecue', fun: 'Come hungry' },
  { match: /\bpicnic/i, name: 'Picnic', fun: 'Bring a blanket' },
  { match: /\bcoffee/i, name: 'Coffee', fun: 'Coffee run' },
  { match: /\b(drinks|cocktails|beers|happy hour)\b/i, name: 'Drinks', fun: 'First round' },
  { match: /\bkaraoke/i, name: 'Karaoke', fun: 'Warm up your voice' },
  { match: /\b(board games?|game night|games night|poker)\b/i, name: 'Game night', fun: 'Bring your game face' },
  { match: /\b(movie|film|cinema)/i, name: 'Movie night', fun: 'Save me a seat' },
  { match: /\b(concert|gig|show)\b/i, name: 'Concert', fun: 'Front row, maybe' },
  { match: /\bbirthday/i, name: 'Birthday', fun: 'Cake is involved' },
  { match: /\bbowling/i, name: 'Bowling', fun: 'Bumpers optional' },
  { match: /\bbeach/i, name: 'Beach day', fun: 'Sand everywhere' },
  { match: /\b(hike|hiking)/i, name: 'Hike', fun: 'Boots on' },
  { match: /\b(climb|climbing)\b/i, name: 'Climbing', fun: 'Chalk up' },
  { match: /\b(swim|swimming)\b/i, name: 'Swim', fun: 'Bring a towel' },
  { match: /\b(run|running)\b/i, name: 'Run', fun: 'Easy miles' },
  { match: /\b(road ?trip)/i, name: 'Road trip', fun: 'Pack light' },
  { match: /\b(house ?warming|party)\b/i, name: 'Party', fun: 'Stay late' },
];

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Where, when the description says "at somewhere". Clock times and "at night" are not places. */
function placeIn(text: string): string | null {
  for (const found of text.matchAll(/(?:\bat|@)\s+(?=([^,.;!?\n]+))/gi)) {
    const said = found[1]!
      .split(new RegExp(`\\s+(?:on|this|next|tonight|today|tomorrow|at|around|from|with|for|and|then|before|after|so|if|because|${DAY}|${CLOCK})\\b`, 'i'))[0]!
      .trim();
    if (!said || new RegExp(`^(?:\\d+\\b|${CLOCK}|night|least|once|all|some|around|about)`, 'i').test(said) || said.length > 60) continue;
    return upper(said);
  }
  return null;
}

/** The start time, as "19:30". A bare "at 7" is the evening, unless it is about breakfast or the morning. */
function timeIn(text: string): string | null {
  if (/\bnoon\b/i.test(text)) return '12:00';
  const said = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) ?? text.match(/(?:\bat|\baround|@)\s+(\d{1,2})(?::(\d{2}))?(?!\d|\s*(?:st|nd|rd|th|people|of)\b)/i);
  if (!said) return null;
  let hour = Number(said[1]);
  const minute = Number(said[2] ?? 0);
  if (hour > 23 || minute > 59) return null;
  const half = said[3]?.toLowerCase();
  if (half && (hour < 1 || hour > 12)) return null;
  const morning = /\b(breakfast|brunch|morning)\b/i.test(text);
  if (half ? half === 'pm' && hour < 12 : hour >= 1 && hour <= (morning ? 4 : 10)) hour += 12;
  if (half === 'am' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** The days it names, soonest first. More than one means the group votes. */
function datesIn(text: string, today: string): string[] {
  const dates = new Set<string>();
  const weekday = fromDateString(today).getDay();
  if (/\b(today|tonight|this evening)\b/i.test(text)) dates.add(today);
  if (/\btomorrow\b/i.test(text)) dates.add(addDays(today, 1));
  for (const [, next, name] of text.matchAll(new RegExp(`\\b(next\\s+)?(${DAY})s?\\b`, 'gi'))) {
    const ahead = (DAYS.indexOf(name!.toLowerCase()) - weekday + 7) % 7 || 7;
    // "Next Friday" is the one in the week after this one, which ends on Sunday.
    dates.add(addDays(today, next && ahead <= (7 - weekday) % 7 ? ahead + 7 : ahead));
  }
  const year = Number(today.slice(0, 4));
  const add = (month: string, day: string) => {
    const at = MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1;
    const make = (y: number) => `${y}-${String(at).padStart(2, '0')}-${day.padStart(2, '0')}`;
    if (Number(day) < 1 || Number(day) > new Date(year, at, 0).getDate()) return;
    dates.add(make(year) < today ? make(year + 1) : make(year));
  };
  const named = [
    ...[...text.matchAll(new RegExp(`\\b(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, 'gi'))].map((m) => [m[1]!, m[2]!] as const),
    ...[...text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})\\b`, 'gi'))].map((m) => [m[2]!, m[1]!] as const),
  ];
  // "Saturday, January 10" is one day, said twice.
  if (named.length > 0) dates.clear();
  for (const [month, day] of named) add(month, day);
  // "Saturday the 7th or 14th": the next month that has that day still ahead.
  const nth = named.length > 0 ? [] : [...text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b(?!\s+(?:birthday|anniversary|time|floor|street|st|ave|avenue))/gi)].map((m) => Number(m[1]));
  if (nth.length > 0) dates.clear();
  for (const day of nth) {
    const [y, m, now] = today.split('-').map(Number) as [number, number, number];
    const at = day >= now ? new Date(y, m - 1, 1) : new Date(y, m, 1);
    if (day < 1 || day > new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate()) continue;
    dates.add(`${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  return [...dates].sort().slice(0, 10);
}

export function readPlan(description: string, today: string): PlanAutofill {
  const time = timeIn(description);
  const place = placeIn(description);
  const days = datesIn(description, today);
  return { title: null, kind: null, link: null, note: null, places: place ? [place] : [], dates: days.map((date) => ({ date, time, durationMinutes: null })) };
}

/** What is left of the first sentence without the asking and the when: "who wants to go axe throwing on friday" is "Axe throwing". */
function plain(description: string): string {
  const cut = description
    .trim()
    .split(/[\n,.;!?]/)[0]!
    .replace(new RegExp(`\\s*\\b(?:(?:on|this|next)\\s+)?(?:${DAY}s?|tonight|today|tomorrow|weekend)\\b.*$`, 'i'), '')
    .replace(new RegExp(`\\s*(?:\\bat|\\baround|@)?\\s*(?:${CLOCK})\\b.*$`, 'i'), '')
    .replace(/\s+(?:at|around)\s+\d.*$/i, '');
  const bare = cut.replace(/^(?:(?:hey|so|ok|okay|guys|everyone|lets|let’s|let's|we should|we could|should we|i want to|i wanna|who wants to|who’s up for|who's up for|anyone up for|anyone want to|want to|wanna|thinking of|going|go|do|have|get|to|for|a|an|the|some)\s+)+/i, '');
  if (bare.length < 3) return '';
  if (bare.length <= 40) return upper(bare);
  const short = bare.slice(0, 40);
  return upper(short.slice(0, short.lastIndexOf(' ') > 10 ? short.lastIndexOf(' ') : 40));
}

/** Up to three titles for what the host has written so far. */
export function titleIdeas(description: string): string[] {
  if (description.trim().length < 3) return [];
  const place = placeIn(description);
  const kind = KINDS.find((k) => k.match.test(description));
  if (!kind) return [plain(description)].filter(Boolean);
  const day = description.match(new RegExp(`\\b${DAY}\\b`, 'i'))?.[0] ?? (/\btonight\b/i.test(description) ? 'tonight' : null);
  const low = kind.name.toLowerCase();
  const dated = day ? (day.toLowerCase() === 'tonight' ? `${kind.name} tonight` : `${upper(day.toLowerCase())} ${low}`) : null;
  const whose = kind.name === 'Birthday' ? description.match(/\b([A-Z][\p{L}]+)(?:’|')s\s+birthday/u)?.[1] : null;
  const ideas = [whose ? `${whose}’s birthday` : null, place ? `${kind.name} at ${/^my\b/i.test(place) ? place.toLowerCase() : place}` : null, dated, kind.fun, kind.name];
  return [...new Set(ideas.filter((idea): idea is string => idea !== null))].slice(0, 3);
}
