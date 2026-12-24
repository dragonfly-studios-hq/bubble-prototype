import type { BubbleActivity, EventSummary, HomeAction, PinnedBubble } from '@bubble/shared';
import type { Href } from 'expo-router';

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
  }
}

export const actionsHidden = (count: number, shown: number) => Math.max(0, count - shown);

/** '9+' past nine, so a pin's badge stays a small circle. */
export const pinBadge = (count: number) => (count > 9 ? '9+' : String(count));

/** Pinned bubbles with their unread count, the one with the latest activity first. Quiet ones keep the order they were pinned in. */
export function rankPins(pins: PinnedBubble[], activity: Map<string, BubbleActivity>): { id: string; name: string; unread: number }[] {
  const latest = (id: string) => activity.get(id)?.last?.at ?? '';
  return pins
    .map((pin, order) => ({ ...pin, unread: activity.get(pin.id)?.unread ?? 0, order }))
    .sort((a, b) => latest(b.id).localeCompare(latest(a.id)) || a.order - b.order)
    .map(({ order: _order, ...pin }) => pin);
}
