import type { EventSummary, HomeAction, HomeThread, PinnedBubble } from '@bubble/shared';
import type { Href } from 'expo-router';

import { deviceTimeZone, formatClock, formatDay } from '@/events/rules';
import { postSummary } from '@/feed/rules';
import { threadPreviewLine, unreadLabel } from '@/messages/rules';

/** The day and clock time an instant has in a time zone, as 'YYYY-MM-DD' and 'HH:MM'. */
export function zonedParts(iso: string, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${String(Number(get('hour')) % 24).padStart(2, '0')}:${get('minute')}` };
}

/** 'Sat, Mar 3 · 6:30 PM' for an instant, in the viewer's own time zone. */
export function viewerTime(startsAt: string, zone = deviceTimeZone()) {
  const { date, time } = zonedParts(startsAt, zone);
  return `${formatDay(date)} · ${formatClock(time)}`;
}

/** The same gathering with its day and time expressed where the viewer is, so nothing needs a zone caption. */
export function inViewerZone(event: EventSummary, zone = deviceTimeZone()): EventSummary {
  if (!event.startsAt) return event;
  const { date, time } = zonedParts(event.startsAt, zone);
  return { ...event, localDate: date, localTime: time, timeZone: zone };
}

export type ActionLine = { title: string; detail: string; href: Href | null };

/** What a prompt says and where tapping it goes. An invitation has no destination: it is answered in place. */
export function describeAction(action: HomeAction, zone = deviceTimeZone()): ActionLine {
  switch (action.kind) {
    case 'invitation':
      return { title: `Invitation to ${action.bubbleName}`, detail: action.invitedBy ? `From ${action.invitedBy}` : '', href: null };
    case 'referral':
      return {
        title: `${action.count} ${action.count === 1 ? 'referral' : 'referrals'} to review`,
        detail: action.bubbleName,
        href: { pathname: '/bubble/[id]', params: { id: action.bubbleId } },
      };
    case 'invite':
      return {
        title: `Invite people to ${action.bubbleName}`,
        detail: 'You’re the only one here so far.',
        href: { pathname: '/bubble/[id]', params: { id: action.bubbleId } },
      };
    case 'poll':
      return {
        title: action.pollKind === 'date' ? `Vote on dates for ${action.title}` : `Vote on the options for ${action.title}`,
        detail: action.dueAt ? `${action.bubbleName} · ${viewerTime(action.dueAt, zone)}` : action.bubbleName,
        href: { pathname: '/event/[eventId]', params: { eventId: action.id } },
      };
    case 'rsvp':
      return {
        title: `Say if you’re coming to ${action.title}`,
        detail: `${action.bubbleName} · ${action.dueAt ? viewerTime(action.dueAt, zone) : ''}`,
        href: { pathname: '/event/[eventId]', params: { eventId: action.id } },
      };
  }
}

export const actionsHidden = (count: number, shown: number) => Math.max(0, count - shown);

/** Moves one pin up (-1) or down (+1). Returns the same list when it cannot move. */
export function movePin(pins: PinnedBubble[], index: number, step: -1 | 1): PinnedBubble[] {
  const target = index + step;
  if (index < 0 || target < 0 || target >= pins.length) return pins;
  const next = [...pins];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

const PREVIEW = 110;

export function threadPreview(thread: HomeThread) {
  if (thread.source === 'dm') return threadPreviewLine(thread.thread);
  const text = postSummary(thread.post).replace(/\s+/g, ' ').trim();
  return text.length > PREVIEW ? `${text.slice(0, PREVIEW - 1)}…` : text;
}

export function threadMeta(thread: HomeThread) {
  if (thread.source === 'dm') return thread.thread.unread > 0 ? unreadLabel(thread.thread.unread) : 'Message';
  const replies = thread.post.replyCount;
  return `${thread.post.authorName}${replies > 0 ? ` · ${replies} ${replies === 1 ? 'reply' : 'replies'}` : ''}`;
}

/** Who or what a recent conversation is with: a bubble's name, or a person's. */
export const threadTitle = (thread: HomeThread) => (thread.source === 'dm' ? thread.thread.other.displayName : thread.bubbleName);

export const threadKey = (thread: HomeThread) => (thread.source === 'dm' ? `dm-${thread.thread.other.userId}` : `post-${thread.post.id}`);

/** Where tapping a recent conversation goes. */
export function threadHref(thread: HomeThread): Href {
  return thread.source === 'dm'
    ? { pathname: '/messages/[userId]', params: { userId: thread.thread.other.userId } }
    : { pathname: '/post/[postId]', params: { postId: thread.post.id } };
}
