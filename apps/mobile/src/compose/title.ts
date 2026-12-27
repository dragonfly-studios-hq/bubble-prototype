import type { ActivityType } from '@bubble/shared';

/**
 * A title is either something the member did ("I ran 10k on Sunday") or a question or request for advice
 * ("Which dress looks better?", "I am looking for recommendations for a microwave"). Questions end with "?" or
 * say they are asking; everything else is something they did.
 */
const ASKING =
  /\b(looking for|recommendations? (for|on)|recommend me|suggestions? (for|on)|any (recommendations?|suggestions?|ideas?|tips)|anyone (know|knows|have|has|tried|recommend)|need (advice|help|ideas|a recommendation)|help me (choose|pick|decide))\b/i;

export function titleType(title: string): Extract<ActivityType, 'did' | 'ask'> {
  const text = title.trim();
  return text.endsWith('?') || ASKING.test(text) ? 'ask' : 'did';
}

/** What a title's wording says about how the member felt: 5 for praise, 1 for a warning, 3 for lukewarm or mixed. */
const PRAISE = /\b(loved?|amazing|awesome|fantastic|excellent|delicious|incredible|best|great|fabulous|perfect|wonderful|must[- ](try|see|read|watch|go)|worth it|highly recommend|recommend(ed)?)\b/i;
const NOT_RECOMMEND = /\b(would not|wouldn['’]t|don['’]t|do not) recommend/gi;
const WARNING = /\b(terrible|awful|horrible|hated?|worst|disappointing|disappointed|avoid|skip|overrated|waste of|bad|not worth|(would not|wouldn['’]t|don['’]t|do not) recommend)\b/i;
const LUKEWARM = /\b(ok|okay|fine|decent|mixed|meh|so-so|average|not bad|not great|not that good|didn['’]t love)\b/i;
const NOT_BAD = /\b(not bad|so-so|not great|not that good|didn['’]t love)\b/i;

/**
 * The rating a member's own words suggest, or null when the text doesn't recommend or warn about anything.
 * Mixed feelings ("loved the food, awful service") come out as 3. A rules stand-in until a language model is available.
 */
export function ratingCue(text: string): 1 | 3 | 5 | null {
  if (NOT_BAD.test(text)) return 3;
  const warning = WARNING.test(text);
  // "would not recommend" is a warning, not also praise.
  const praise = PRAISE.test(text.replace(NOT_RECOMMEND, ''));
  if (praise && warning) return 3;
  if (warning) return 1;
  if (praise) return 5;
  return LUKEWARM.test(text) ? 3 : null;
}
