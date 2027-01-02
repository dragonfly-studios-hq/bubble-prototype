import type { Bubble, BubbleActivity, EventSummary, HomeAction } from '@bubble/shared';
import type { Href } from 'expo-router';

import { sectionBubbles } from '@/bubbles/rules';
import { deviceTimeZone, formatClock, formatDay } from '@/events/rules';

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
        title: action.count === 1 ? 'Someone to let in' : `${action.count} people to let in`,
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
  }
}

export const actionsHidden = (count: number, shown: number) => Math.max(0, count - shown);

/** "1 member", "5 members". */
export const memberLine = (count: number) => (count === 1 ? '1 member' : `${count} members`);

/** Pinned bubbles first, in the order they were pinned, then the ones with something new, then the rest. */
export function cardOrder(bubbles: Bubble[], pinnedIds: string[], activity: Map<string, BubbleActivity>): Bubble[] {
  const { pinned, unread, rest } = sectionBubbles(bubbles, pinnedIds, activity);
  return [...pinned, ...unread, ...rest];
}
