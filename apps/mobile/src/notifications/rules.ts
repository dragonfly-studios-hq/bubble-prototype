import type { Notification } from '@bubble/shared';
import type { Href } from 'expo-router';

export type NotificationLine = { title: string; detail: string | null; href: Href };

const startLabel = (iso: string, timeZone: string) => {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;
  try {
    return when.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone });
  } catch {
    return null;
  }
};

const bubbleName = (n: Notification) => n.bubble?.name ?? 'a bubble';
const who = (n: Notification) => n.actor?.displayName ?? 'Someone';

/** 'starts in 2 hours' from a reminder's detail: minutes ('120m'), or the older '1h' and '24h'. */
function reminderPhrase(detail: string | null) {
  const minutes = detail?.endsWith('m') ? Number(detail.slice(0, -1)) : detail === '1h' ? 60 : detail === '24h' ? 1440 : NaN;
  if (!Number.isFinite(minutes)) return 'is coming up';
  if (minutes <= 60) return minutes === 60 ? 'starts within the hour' : `starts in ${minutes} minutes`;
  if (minutes < 1440) return `starts in ${Math.round(minutes / 60)} hours`;
  return minutes === 1440 ? 'is tomorrow' : `is in ${Math.round(minutes / 1440)} days`;
}

/** What a notification says and where it leads. Message text is never part of it. */
export function describeNotification(n: Notification): NotificationLine {
  switch (n.kind) {
    case 'invitation':
      return { title: `${who(n)} invited you to ${bubbleName(n)}`, detail: null, href: '/join' };
    case 'message':
      return {
        title: `${who(n)} sent you a message`,
        detail: null,
        href: n.actor ? { pathname: '/messages/[userId]', params: { userId: n.actor.userId } } : '/inbox',
      };
    case 'reply':
      return {
        title: `${who(n)} replied to you`,
        detail: bubbleName(n),
        href: n.postId ? { pathname: '/post/[postId]', params: { postId: n.postId } } : '/',
      };
    case 'mention':
      return {
        title: `${who(n)} mentioned you in a post`,
        detail: bubbleName(n),
        href: n.postId ? { pathname: '/post/[postId]', params: { postId: n.postId } } : '/',
      };
    case 'reaction':
      return {
        title: `${who(n)} reacted to your ${n.replyId ? 'reply' : 'post'}`,
        detail: bubbleName(n),
        href: n.postId ? { pathname: '/post/[postId]', params: { postId: n.postId } } : '/',
      };
    case 'member_joined':
      return {
        title: `${who(n)} joined ${bubbleName(n)}`,
        detail: null,
        href: n.bubble ? { pathname: '/bubble/[id]', params: { id: n.bubble.id } } : '/',
      };
    case 'event_created':
      return {
        title: `${who(n)} planned ${n.event?.title ?? 'a plan'}`,
        detail: [bubbleName(n), n.event?.startsAt && startLabel(n.event.startsAt, n.event.timeZone)].filter(Boolean).join(' · '),
        href: n.event ? { pathname: '/event/[eventId]', params: { eventId: n.event.id } } : '/',
      };
    case 'event_updated':
      return {
        title: n.detail === 'poll' ? `${who(n)} reopened voting on ${n.event?.title ?? 'a plan'}` : `${who(n)} updated ${n.event?.title ?? 'a plan'}`,
        detail: [bubbleName(n), n.event?.startsAt && startLabel(n.event.startsAt, n.event.timeZone)].filter(Boolean).join(' · '),
        href: n.event ? { pathname: '/event/[eventId]', params: { eventId: n.event.id } } : '/',
      };
    case 'reminder': {
      const title = n.event?.title ?? 'A plan';
      return {
        title: `${title} ${reminderPhrase(n.detail)}`,
        detail: (n.event?.startsAt && startLabel(n.event.startsAt, n.event.timeZone)) || bubbleName(n),
        href: n.event ? { pathname: '/event/[eventId]', params: { eventId: n.event.id } } : '/',
      };
    }
  }
}

export const unreadNotificationsLabel = (count: number) =>
  count === 1 ? '1 unread notification' : `${count} unread notifications`;

/** Where a tapped push alert goes. Alerts carry only a kind and an id, so they open the matching list. */
export function pushDestination(data: unknown): Href | null {
  const kind = data && typeof data === 'object' ? (data as { kind?: unknown }).kind : undefined;
  switch (kind) {
    case 'message':
      return '/inbox';
    case 'invitation':
      return '/join';
    case 'reply':
    case 'mention':
    case 'reaction':
    case 'member_joined':
    case 'event_created':
    case 'event_updated':
    case 'reminder':
      return '/notifications';
    default:
      return null;
  }
}
