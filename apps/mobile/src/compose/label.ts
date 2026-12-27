import type { ActivityType, TitleLink } from '@bubble/shared';

/**
 * The emoji a title suggests: 📖 for reading, 🧑‍🍳 for cooking, ⚽ for soccer, ❓ for a question. The first matching rule
 * wins, so the more specific ones come first. A rules stand-in until a language model is available.
 */
const RULES: [RegExp, string][] = [
  [/\b(read|reading|reread|rereading|books?|novels?|audiobooks?)\b/i, '📖'],
  [/\b(cook|cooked|cooking|bake|baked|baking|chef|recipes?)\b/i, '🧑‍🍳'],
  [/\b(soccer|football)\b/i, '⚽'],
  [/\bbasketball\b/i, '🏀'],
  [/\b(tennis|pickleball)\b/i, '🎾'],
  [/\b(run|ran|running|jog|jogged|jogging|marathon|half marathon|\d+k)\b/i, '🏃'],
  [/\b(hike|hiked|hiking|trail)\b/i, '🥾'],
  [/\b(swim|swam|swimming)\b/i, '🏊'],
  [/\b(bike|biked|biking|cycle|cycled|cycling)\b/i, '🚴'],
  [/\b(gym|workout|worked out|lifting|weights|crossfit)\b/i, '🏋️'],
  [/\b(yoga|meditat\w*)\b/i, '🧘'],
  [/\b(movies?|films?|cinema|watch|watched|watching)\b/i, '🎬'],
  [/\b(concert|music|songs?|albums?|listen|listened|listening|gig)\b/i, '🎵'],
  [/\b(games?|gaming|video games?|board games?)\b/i, '🎮'],
  [/\b(beach|surf|surfed|surfing)\b/i, '🏖️'],
  [/\b(trip|travel|travelled|traveled|flight|flew|vacation|holiday|airport)\b/i, '✈️'],
  [/\b(birthday|bday)\b/i, '🎂'],
  [/\b(wedding|engaged|engagement)\b/i, '💍'],
  [/\b(graduat\w*|degree|diploma)\b/i, '🎓'],
  [/\b(party|celebrat\w*)\b/i, '🎉'],
  [/\b(new job|promotion|promoted|interview|started work)\b/i, '💼'],
  [/\b(moved|new home|new apartment|new house)\b/i, '🏠'],
  [/\b(bought|shopping|shopped)\b/i, '🛍️'],
  [/\b(dog|puppy)\b/i, '🐶'],
  [/\b(baby|newborn)\b/i, '👶'],
  [/\b(paint|painted|painting|museum|gallery|drew|drawing)\b/i, '🎨'],
  [/\b(coffee|latte|cafe|café)\b/i, '☕'],
  [/\b(dinner|lunch|brunch|breakfast|restaurant|ate|eat|eating|pizza|ramen|sushi|tacos?)\b/i, '🍽️'],
];

/** What a member can pick instead, with "no label" as the other choice. */
export const LABEL_CHOICES = [
  '📖', '🧑‍🍳', '🍽️', '☕', '⚽', '🏀', '🎾', '🏃', '🥾', '🏊', '🚴', '🏋️', '🧘', '🎬', '🎵', '🎮', '✈️', '🏖️', '🎂', '🎉', '🎓',
  '💼', '🏠', '🛍️', '🐶', '👶', '🎨', '❤️', '⭐', '❓',
];

/** The label for a title, or null when nothing in it says what the post is about. Questions are always ❓. Names of tagged people are ignored. */
export function labelFor(title: string, type: ActivityType, links: TitleLink[] = []): string | null {
  if (type === 'ask') return '❓';
  const words = links.reduce((text, link) => (link.kind === 'member' ? text.replace(link.text, ' ') : text), title);
  for (const [pattern, emoji] of RULES) if (pattern.test(words)) return emoji;
  return null;
}
