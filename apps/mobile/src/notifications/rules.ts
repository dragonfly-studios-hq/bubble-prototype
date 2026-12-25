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

const plan = (n: Notification) => n.event?.title ?? 'a get-together';
const toPlan = (n: Notification): Href => (n.event ? { pathname: '/event/[eventId]', params: { eventId: n.event.id } } : '/');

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
    case 'cohost':
      return { title: `${who(n)} shared the keys to ${plan(n)}`, detail: 'You’re hosting it too', href: toPlan(n) };
    case 'host_said':
      return { title: `${who(n)} has something to say`, detail: plan(n), href: toPlan(n) };
    case 'door_open':
      return { title: `${who(n)}’s door is open`, detail: plan(n), href: toPlan(n) };
    case 'arrived':
      return { title: `${who(n)} is here`, detail: plan(n), href: toPlan(n) };
    case 'thanks':
      return { title: `${who(n)} says thank you`, detail: plan(n), href: toPlan(n) };
    case 'introduction':
      return { title: `${who(n)} wants you to meet someone`, detail: null, href: '/' };
    case 'connected':
      return {
        title: `You and ${who(n)} both said yes`,
        detail: 'Say hello',
        href: n.actor ? { pathname: '/messages/[userId]', params: { userId: n.actor.userId } } : '/inbox',
      };
    case 'matched':
      return { title: `${who(n)} and ${n.detail ?? 'your friend'} both said yes`, detail: 'You’re the reason they met', href: '/' };
    case 'sunday':
      return {
        title: 'Sunday’s results are in',
        detail: bubbleName(n),
        href: n.bubble ? { pathname: '/sunday/[bubbleId]', params: { bubbleId: n.bubble.id } } : '/',
      };
    case 'lore':
      return {
        title: `${who(n)} made something you said Lore`,
        detail: bubbleName(n),
        href: n.bubble ? { pathname: '/feed/[id]', params: { id: n.bubble.id, tab: 'lore' } } : '/',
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

/** Where a tapped push alert goes. Alerts carry only a kind and an id, so most open the matching list. */
export function pushDestination(data: unknown): Href | null {
  const { kind, bubbleId, eventId } = (data && typeof data === 'object' ? data : {}) as { kind?: unknown; bubbleId?: unknown; eventId?: unknown };
  switch (kind) {
    case 'message':
      return '/inbox';
    case 'chat':
      return typeof bubbleId === 'string' ? { pathname: '/feed/[id]', params: { id: bubbleId } } : '/bubbles';
    case 'sunday':
      return typeof bubbleId === 'string' ? { pathname: '/sunday/[bubbleId]', params: { bubbleId } } : '/notifications';
    case 'lore':
      return typeof bubbleId === 'string' ? { pathname: '/feed/[id]', params: { id: bubbleId, tab: 'lore' } } : '/notifications';
    case 'invitation':
    case 'introduction':
      return '/';
    case 'cohost':
    case 'host_said':
    case 'door_open':
    case 'arrived':
    case 'thanks':
      return typeof eventId === 'string' ? { pathname: '/event/[eventId]', params: { eventId } } : '/notifications';
    case 'connected':
    case 'matched':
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
