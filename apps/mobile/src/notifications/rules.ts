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

/** What a notification says and where it leads. Message text is never part of it. */
export function describeNotification(n: Notification): NotificationLine {
  switch (n.kind) {
    case 'invitation':
      return { title: `${who(n)} invited you to ${bubbleName(n)}`, detail: null, href: '/' };
    case 'message':
      return {
        title: `${who(n)} sent you a message`,
        detail: null,
        href: n.actor ? { pathname: '/messages/[userId]', params: { userId: n.actor.userId } } : '/inbox',
      };
    case 'chat':
      return {
        title: `New messages in ${bubbleName(n)}`,
        detail: null,
        href: n.bubble ? { pathname: '/feed/[id]', params: { id: n.bubble.id } } : '/',
      };
    case 'reply':
      return {
        title: `${who(n)} replied to you`,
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
        title: `${who(n)} planned ${n.event?.title ?? 'a get-together'}`,
        detail: [bubbleName(n), n.event?.startsAt && startLabel(n.event.startsAt, n.event.timeZone)].filter(Boolean).join(' · '),
        href: n.event ? { pathname: '/event/[eventId]', params: { eventId: n.event.id } } : '/',
      };
    case 'reminder': {
      const soon = n.detail === '1h';
      const title = n.event?.title ?? 'A get-together';
      return {
        title: soon ? `${title} starts within the hour` : `${title} is tomorrow`,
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
  const { kind, bubbleId } = (data && typeof data === 'object' ? data : {}) as { kind?: unknown; bubbleId?: unknown };
  switch (kind) {
    case 'message':
      return '/inbox';
    case 'chat':
      return typeof bubbleId === 'string' ? { pathname: '/feed/[id]', params: { id: bubbleId } } : '/bubbles';
    case 'invitation':
      return '/';
    case 'reply':
    case 'reaction':
    case 'member_joined':
    case 'event_created':
    case 'reminder':
      return '/notifications';
    default:
      return null;
  }
}
