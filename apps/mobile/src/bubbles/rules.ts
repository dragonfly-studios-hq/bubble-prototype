import type { Bubble, BubbleActivity, BubbleMember } from '@bubble/shared';

// Mirrors the server limit so the UI can explain it. The server stays the authority.
export const MAX_ADMINS = 3;

export const adminCount = (bubble: Bubble) => bubble.members.filter((m) => m.role === 'admin').length;

export const canPromote = (bubble: Bubble) => adminCount(bubble) < MAX_ADMINS;

export const canDemote = (bubble: Bubble) => adminCount(bubble) > 1;

/** The host is the creator, or whoever they handed the bubble to. Other admins are co-hosts. */
export const isHostMember = (bubble: Bubble, member: BubbleMember) => member.host === true || bubble.hostId === member.userId;
export const isHostOf = (bubble: Bubble, userId: string) => bubble.hostId === userId;
/** Whether this person has the host's own powers. Falls back to "last admin" for a bubble that doesn't say who hosts. */
export const hostsBubble = (bubble: Bubble, userId: string) => (bubble.hostId ? bubble.hostId === userId : bubble.role === 'admin' && adminCount(bubble) === 1);

// The host cannot just leave: they hand the bubble to another member, or close it if nobody else is in it. Co-hosts leave freely.
export type LeaveAction = 'leave' | 'hand-over' | 'close';

export function leaveAction(bubble: Bubble, userId: string): LeaveAction {
  if (!hostsBubble(bubble, userId)) return 'leave';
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

export type BubbleSections = { pinned: Bubble[]; unread: Bubble[]; rest: Bubble[] };

/**
 * A bubble appears in exactly one section: Pinned (in the order they were pinned, even with news), then Unread, then the
 * rest. Unread and the rest are newest activity first; bubbles with no activity follow, by name.
 */
export function sectionBubbles(bubbles: Bubble[], pinnedIds: string[], activity: Map<string, BubbleActivity>): BubbleSections {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  const pinned = pinnedIds.flatMap((id) => byId.get(id) ?? []);
  const taken = new Set(pinned.map((bubble) => bubble.id));
  const when = (bubble: Bubble) => time(activity.get(bubble.id));
  const ordered = bubbles
    .filter((bubble) => !taken.has(bubble.id))
    .sort((a, b) => when(b) - when(a) || a.name.localeCompare(b.name));
  return {
    pinned,
    unread: ordered.filter((bubble) => newsCount(activity.get(bubble.id), !!bubble.merge) > 0),
    rest: ordered.filter((bubble) => newsCount(activity.get(bubble.id), !!bubble.merge) === 0),
  };
}

/** Everything new in a bubble. Only merged bubbles still have a group chat, so only theirs counts. */
export const newsCount = (entry: BubbleActivity | undefined, merged = false) => (entry ? entry.unread + (merged ? entry.chat.unread : 0) : 0);

/** Albums and posts sit inside Lore, so the bubble keeps four places. */
export type BubbleTab = 'chat' | 'list' | 'plans' | 'lore' | 'albums' | 'posts';
const TABS: readonly string[] = ['chat', 'list', 'plans', 'lore', 'albums', 'posts'] satisfies BubbleTab[];
export const asTab = (asked: string | undefined): BubbleTab => (asked && TABS.includes(asked) ? (asked as BubbleTab) : 'chat');
export type Latest = { at: string; line: string; tab: BubbleTab };

/** The latest thing in a bubble, whether it was said in the chat, posted or planned, and where to find it. */
export function latestOf(entry: BubbleActivity | undefined): Latest | null {
  const chat = entry?.chat.last ?? null;
  const other = entry?.last ?? null;
  if (chat && (!other || Date.parse(chat.at) >= Date.parse(other.at))) {
    const files = chat.attachmentCount === 1 ? 'sent a photo or video' : `sent ${chat.attachmentCount} files`;
    const who = chat.mine ? 'You' : chat.actor.displayName;
    return { at: chat.at, line: chat.text ? `${who}: ${chat.text}` : `${who} ${files}`, tab: 'chat' };
  }
  return other ? { at: other.at, line: activityLine(other), tab: other.kind === 'event' ? 'plans' : 'posts' } : null;
}

const time = (entry: BubbleActivity | undefined) => Date.parse(latestOf(entry)?.at ?? '') || 0;

/** A merge pops at noon the day after, so this covers tonight and tomorrow night. */
const SOON = 60 * 3_600_000;

/** Bubbles for the row on Home: a merge that is about to happen, then pinned ones, in their pinned order, then whichever had something happen last. */
export function rowOrder(bubbles: Bubble[], pinnedIds: string[], activity: Map<string, BubbleActivity>, now: number): Bubble[] {
  const { pinned, unread, rest } = sectionBubbles(bubbles, pinnedIds, activity);
  const all = [...pinned, ...unread, ...rest];
  const soon = (bubble: Bubble) => !!bubble.merge && Date.parse(bubble.merge.popsAt) - now < SOON;
  return [...all.filter(soon), ...all.filter((bubble) => !soon(bubble))];
}

/** "Mary: Next book picked", "You: On my way" or "Mary planned Yoga"; says so when nothing has happened yet. */
export function activityLine(last: BubbleActivity['last']): string {
  if (!last) return 'Nothing yet';
  const who = last.mine ? 'You' : last.actor.displayName;
  if (last.kind === 'event') return `${who} planned ${last.text}`;
  return last.postKind === 'activity' ? `${who} shared ${last.text}` : `${who}: ${last.text}`;
}

/** A compact age for a list row: "now", "5m", "3h", "2d", then a date. */
export function shortAge(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor(Math.max(0, now - then) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`;
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Who is in a bubble, you first: "You, Dev, Kabir and 2 more". */
export function whoLine(members: { userId: string; displayName: string }[], userId: string | undefined): string {
  const names = [...members.filter((m) => m.userId === userId).map(() => 'You'), ...members.filter((m) => m.userId !== userId).map((m) => m.displayName)];
  if (names.length <= 1) return 'Just you so far';
  return names.length <= 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
}
