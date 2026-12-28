import type { Bubble, EventSummary } from '@bubble/shared';

import { describeWhen } from '@/events/rules';

export type HostNote = { key: string; title: string; line: string; button: string; to: { eventId: string } | 'plan' };

/** What a host could do for the group right now, most pressing first, each with the one button that does it. */
export function hostNotes(bubble: Pick<Bubble, 'members'>, undated: EventSummary[], upcoming: EventSummary[]): HostNote[] {
  const notes: HostNote[] = undated.map((event) => ({
    key: `date-${event.id}`,
    title: `${event.title} needs a date`,
    line: 'Pick the one that suits most people.',
    button: 'Pick a date',
    to: { eventId: event.id },
  }));
  const next = upcoming[0];
  if (next) {
    const { yes, maybe, no } = next.counts;
    const silent = bubble.members.length - yes - maybe - no;
    if (silent > 0 && bubble.members.length > 1) {
      notes.push({
        key: `quiet-${next.id}`,
        title: `${silent} ${silent === 1 ? 'person hasn’t' : 'people haven’t'} answered`,
        line: `${next.title}, ${describeWhen(next)}`,
        button: 'Open the plan',
        to: { eventId: next.id },
      });
    }
  } else if (undated.length === 0) {
    notes.push({ key: 'plan', title: 'Nothing is planned', line: 'Somebody has to go first.', button: 'Make a plan', to: 'plan' });
  }
  return notes.slice(0, 3);
}
