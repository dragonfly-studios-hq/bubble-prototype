import type { Birthday, PersonPage } from '@bubble/shared';

import { nightLine } from '@/albums/rules';
import { inWords } from '@/titles/rules';

const times = (n: number) => `${n > 10 ? n : inWords(n)} ${n === 1 ? 'night' : 'nights'}`;
const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** What the two of you have done together, or what you have done, said the way a friend would. */
export function togetherLine(person: PersonPage): string {
  const { nights, last, mine, introducedBy } = person;
  if (mine) {
    if (nights === 0) return 'Your nights will add up here.';
    const made = person.introduced ? ` ${upper(person.introduced > 10 ? String(person.introduced) : inWords(person.introduced))} ${person.introduced === 1 ? 'introduction' : 'introductions'} of yours worked out.` : '';
    return `${upper(times(nights))} out with your people.${made}`;
  }
  if (nights === 0) return introducedBy ? `${introducedBy.displayName} introduced you. No nights together yet.` : 'No nights together yet.';
  return `${upper(times(nights))} together.${last ? ` The last was ${last.title}, ${nightLine(last.at)}.` : ''}`;
}

/** Host of four nights, thanked twice. Nothing until they have hosted. */
export const hostLine = ({ hosted, thanks }: Pick<PersonPage, 'hosted' | 'thanks'>) =>
  hosted === 0 ? null : `Hosted ${times(hosted)}${thanks > 0 ? `, thanked ${thanks === 1 ? 'once' : thanks === 2 ? 'twice' : `${thanks} times`}` : ''}.`;

/** "February 29". The year is never asked for. */
export const birthdayLine = ({ month, day }: Birthday) => new Date(2024, month - 1, day).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
