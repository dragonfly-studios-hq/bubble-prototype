import type { RsvpResponse } from '@bubble/shared';

type Choice = { response: RsvpResponse; emoji: string; label: string };

const ALL: Choice[] = [
  { response: 'yes', emoji: '🎉', label: 'I’m going' },
  { response: 'maybe', emoji: '🤔', label: 'Maybe' },
  { response: 'no', emoji: '😕', label: 'Can’t go' },
];

/** What a plan says about the member's own answer, and the one-tap way to change it. */
export function rsvpStatus(response: RsvpResponse | null): { emoji: string; text: string; change: string | null; shortcut: RsvpResponse | null } {
  switch (response) {
    case 'yes':
      return { emoji: '🎉', text: 'You’re going', change: 'Change', shortcut: null };
    case 'maybe':
      return { emoji: '🤔', text: 'You haven’t decided', change: 'Decide', shortcut: null };
    case 'no':
      return { emoji: '😕', text: 'You’re not going', change: 'Change to yes', shortcut: 'yes' };
    default:
      return { emoji: '👋', text: 'Are you going?', change: null, shortcut: null };
  }
}

/** The answers to offer. Choosing the current one again would clear it, so it is left out. */
export const choicesFor = (response: RsvpResponse | null): Choice[] => ALL.filter((choice) => choice.response !== response);
