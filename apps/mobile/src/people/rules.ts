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

/** "Connected since March 2027". Nothing on your own page, or when it isn't known. */
export function connectedLine({ connectedSince }: Pick<PersonPage, 'connectedSince'>): string | null {
  if (!connectedSince) return null;
  const at = new Date(connectedSince);
  return Number.isNaN(at.getTime()) ? null : `Connected since ${at.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
}

/** What the Venn says under it. */
export const commonLine = (count: number) => (count === 0 ? 'No bubbles in common right now' : count === 1 ? '1 bubble in common' : `${count} bubbles in common`);

/** Your bubbles they could be invited to: the ones you host or co-host and they are not in. */
export const inviteBubbles = <B extends { id: string; role: string }>(person: Pick<PersonPage, 'bubbles' | 'mine'>, bubbles: B[]): B[] =>
  person.mine ? [] : bubbles.filter((b) => b.role === 'admin' && !person.bubbles.includes(b.id));
