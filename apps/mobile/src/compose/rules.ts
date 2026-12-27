import type { Contact } from '@bubble/shared';

/** One place a post can go: a bubble (it becomes a post there) or a person (it is sent as a message). */
export type Destination = { key: string; kind: 'bubble' | 'person'; id: string; name: string };

/** Each place costs an upload of every file, so the number is capped. */
export const MAX_DESTINATIONS = 10;

export const bubbleDestination = (bubble: { id: string; name: string }): Destination => ({
  key: `bubble:${bubble.id}`,
  kind: 'bubble',
  id: bubble.id,
  name: bubble.name,
});

export const personDestination = (person: Pick<Contact, 'userId' | 'displayName'>): Destination => ({
  key: `person:${person.userId}`,
  kind: 'person',
  id: person.userId,
  name: person.displayName,
});

/** Adds the place, or removes it if it is already chosen. Does nothing once the limit is reached. */
export function withToggled(chosen: Destination[], place: Destination): Destination[] {
  if (chosen.some((d) => d.key === place.key)) return chosen.filter((d) => d.key !== place.key);
  return chosen.length >= MAX_DESTINATIONS ? chosen : [...chosen, place];
}

/** "Book Club", "Book Club and Hiking", "Book Club, Hiking and Mary", "Book Club, Hiking and 3 more". */
export function summarize(chosen: Destination[]): string {
  const names = chosen.map((d) => d.name);
  if (names.length === 0) return 'Choose where to post';
  if (names.length === 1) return names[0]!;
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

export const bubblesOf = (chosen: Destination[]) => chosen.filter((d) => d.kind === 'bubble');
export const peopleOf = (chosen: Destination[]) => chosen.filter((d) => d.kind === 'person');

/** Who can be tagged: members of every chosen bubble (so each one can see the tag), other than you. */
export function taggable(
  bubbles: { id: string; members: { userId: string; displayName: string }[] }[],
  chosen: Destination[],
  selfId: string | undefined,
): { userId: string; displayName: string }[] {
  const inChosen = bubblesOf(chosen).map((place) => bubbles.find((b) => b.id === place.id)?.members ?? []);
  if (inChosen.length === 0) return [];
  const [first, ...rest] = inChosen;
  return first
    .filter((m) => m.userId !== selfId && rest.every((others) => others.some((o) => o.userId === m.userId)))
    .map(({ userId, displayName }) => ({ userId, displayName }));
}

/** People you could send this to: not someone you blocked, filtered by what was typed. */
export function selectablePeople(contacts: Contact[], query: string): Contact[] {
  const needle = query.trim().toLowerCase();
  return contacts.filter(
    (c) => !c.blockedByMe && (!needle || c.displayName.toLowerCase().includes(needle) || c.bubbles.some((b) => b.toLowerCase().includes(needle))),
  );
}
