/**
 * Name ideas for a new bubble, from its description.
 *
 * This is the one place a language model will plug in later: keep `suggestNames` returning three names
 * for a description, and callers need no change. For now the ideas are made on the phone from themed
 * templates, so nothing about a private group leaves the device.
 */

type Theme = { match: string[]; names: string[] };

const THEMES: Theme[] = [
  { match: ['hik', 'trail', 'camp', 'climb', 'outdoor', 'mountain'], names: ['Trailheads', 'Summit Seekers', 'Boots & Brews'] },
  { match: ['book', 'read', 'novel', 'literat'], names: ['Page Turners', 'The Book Nook', 'Chapter & Verse'] },
  { match: ['brunch', 'dinner', 'lunch', 'cook', 'food', 'eat', 'recipe', 'bak', 'coffee'], names: ['The Supper Club', 'Table for Many', 'Good Eats Crew'] },
  { match: ['football', 'soccer', 'basketball', 'tennis', 'pickleball', 'cricket', 'golf'], names: ['Home Team', 'Off the Bench', 'Extra Time'] },
  { match: ['run', 'gym', 'fitness', 'workout', 'yoga', 'cycl', 'swim', 'sport'], names: ['Pace Setters', 'The Sweat Society', 'Morning Miles'] },
  { match: ['game', 'gaming', 'board', 'puzzle', 'cards', 'chess'], names: ['Game Night Gang', 'Player Two', 'Roll Call'] },
  { match: ['family', 'cousin', 'sibling', 'parent', 'kids'], names: ['Family Table', 'The Clan', 'Home Base'] },
  { match: ['work', 'colleague', 'office', 'team', 'coworker', 'startup'], names: ['The Water Cooler', 'Office Hours', 'Desk Neighbors'] },
  { match: ['travel', 'trip', 'vacation', 'holiday', 'adventure'], names: ['The Wanderers', 'Passport Club', 'Next Stop'] },
  { match: ['music', 'band', 'concert', 'sing', 'jam'], names: ['Sound Check', 'The Encore', 'Open Mic'] },
  { match: ['movie', 'film', 'cinema', 'show', 'series'], names: ['The Popcorn Club', 'Second Screen', 'Roll Credits'] },
  { match: ['school', 'college', 'class', 'alumni', 'university', 'study'], names: ['Class Reunion', 'The Study Group', 'Back in Session'] },
  { match: ['friend', 'crew', 'group', 'hang', 'weekend', 'chat'], names: ['The Usual Suspects', 'Group Chat Heroes', 'Our Corner'] },
];

const GENERIC = ['Our Little Corner', 'The Inner Circle', 'Good People'];

const STOP = new Set(
  (
    'a an and are as at be but by can for from get go has have how i if in is it just let lets like make me my of on or our ' +
    'out so some that the their them then there these they this to up us was we what when where which who will with you your ' +
    'all any did had her him his new not now one see she too two was who why yes day ' +
    'about group place space bubble people friends friend together'
  ).split(' '),
);

const titleCase = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

function keywords(description: string): string[] {
  const seen = new Set<string>();
  for (const word of description.toLowerCase().match(/[a-z][a-z']{2,}/g) ?? []) {
    if (!STOP.has(word)) seen.add(word.replace(/'s$/, ''));
  }
  return [...seen].sort((a, b) => b.length - a.length);
}

function fromKeyword(word: string): string[] {
  const w = titleCase(word);
  return [`${w} Club`, `The ${w} Crew`, `${w} Hour`];
}

/** Up to `count` distinct ideas; a larger `round` gives a fresh set, wrapping around when the ideas run out. */
export function ideasFor(description: string, round = 0, count = 3): string[] {
  const text = description.trim().toLowerCase();
  if (text.length < 3) return [];
  const words = keywords(text);
  const themed = THEMES.filter((theme) => theme.match.some((stem) => words.some((word) => word.startsWith(stem)))).flatMap((theme) => theme.names);
  const lead = words[0] ? fromKeyword(words[0]) : [];
  const pool = [...new Set([...themed, ...lead, ...GENERIC])].filter((name) => name.length <= 60);
  const start = (round * count) % pool.length;
  return Array.from({ length: Math.min(count, pool.length) }, (_, i) => pool[(start + i) % pool.length]!);
}

export async function suggestNames(description: string, round = 0): Promise<string[]> {
  return ideasFor(description, round);
}
