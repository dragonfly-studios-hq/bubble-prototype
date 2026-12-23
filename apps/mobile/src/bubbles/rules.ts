import type { Bubble, BubbleMember } from '@bubble/shared';

// Mirrors the server limit so the UI can explain it. The server stays the authority.
export const MAX_ADMINS = 3;

export const adminCount = (bubble: Bubble) => bubble.members.filter((m) => m.role === 'admin').length;

export const canPromote = (bubble: Bubble) => adminCount(bubble) < MAX_ADMINS;

export const canDemote = (bubble: Bubble) => adminCount(bubble) > 1;

// A last admin cannot just leave: they hand the role to another member, or close the bubble if nobody else is in it.
export type LeaveAction = 'leave' | 'hand-over' | 'close';

export function leaveAction(bubble: Bubble, userId: string): LeaveAction {
  const isLastAdmin = bubble.role === 'admin' && adminCount(bubble) === 1;
  if (!isLastAdmin) return 'leave';
  return bubble.members.some((m) => m.userId !== userId) ? 'hand-over' : 'close';
}

export const successorCandidates = (bubble: Bubble, userId: string): BubbleMember[] =>
  bubble.members.filter((m) => m.userId !== userId);

// Admins first, then by name, so the people in charge are easy to find.
export function orderMembers(members: BubbleMember[]): BubbleMember[] {
  return [...members].sort(
    (a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.displayName.localeCompare(b.displayName),
  );
}

// Custom-scheme link for now; a universal link replaces it once the web domain exists.
export const inviteLink = (token: string) => `bubble://invite/${token}`;

// Pinned bubbles keep the order they were pinned in; the rest stay in the order the account lists them.
export function splitBubbles(bubbles: Bubble[], pinnedIds: string[]): { pinned: Bubble[]; others: Bubble[] } {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  const pinned = pinnedIds.flatMap((id) => byId.get(id) ?? []);
  const taken = new Set(pinned.map((bubble) => bubble.id));
  return { pinned, others: bubbles.filter((bubble) => !taken.has(bubble.id)) };
}
