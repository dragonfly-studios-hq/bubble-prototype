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

const toPost = (n: Notification): Href => (n.postId ? (n.bubble ? { pathname: '/front/[id]', params: { id: n.bubble.id, s: 'post', x: n.postId } } : { pathname: '/post/[postId]', params: { postId: n.postId } }) : '/');
const toBubble = (n: Notification): Href => (n.bubble ? { pathname: '/front/[id]', params: { id: n.bubble.id } } : '/');
const toBets = (n: Notification): Href => (n.bubble ? { pathname: '/bets/[bubbleId]', params: { bubbleId: n.bubble.id } } : '/');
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
        href: n.bubble ? { pathname: '/front/[id]', params: { id: n.bubble.id } } : '/',
      };
    case 'reply':
      return {
        title: `${who(n)} replied to you`,
        detail: bubbleName(n),
        href: toPost(n),
      };
    case 'mention':
      return {
        title: `${who(n)} tagged you in a post`,
        detail: bubbleName(n),
        href: toPost(n),
      };
    case 'reaction':
      return {
        title: `${who(n)} reacted to your ${n.replyId ? 'reply' : 'post'}`,
        detail: bubbleName(n),
        href: toPost(n),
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
        href: n.bubble ? { pathname: '/front/[id]', params: { id: n.bubble.id, s: 'lore' } } : '/',
      };
    case 'bet_said':
      return { title: `${who(n)} says how your bet ended`, detail: bubbleName(n), href: toBets(n) };
    case 'bet_settled':
      return { title: 'A bet you’re in is settled', detail: bubbleName(n), href: toBets(n) };
    case 'down':
      return { title: `${who(n)} is down tonight too`, detail: bubbleName(n), href: toBubble(n) };
    case 'merge_ask':
      return { title: `${who(n)} wants to merge bubbles for a night`, detail: n.detail, href: '/' };
    case 'merge_yes':
      return { title: `${who(n)} said yes to merging`, detail: bubbleName(n), href: toBubble(n) };
    case 'merge_on':
      return { title: `${bubbleName(n)} is merging with ${n.detail ?? 'another bubble'}`, detail: 'Say if you’re coming', href: '/' };
    case 'merge_popped':
      return {
        title: `${bubbleName(n)} popped`,
        detail: 'Who did you click with?',
        href: n.bubble ? { pathname: '/merged/[mergeId]', params: { mergeId: n.bubble.id } } : '/',
      };
    case 'album':
      return {
        title: `Got photos from ${plan(n)}?`,
        detail: 'Drop them in the album',
        href: n.event ? { pathname: '/album/[eventId]', params: { eventId: n.event.id } } : '/',
      };
    case 'offer':
      return { title: `${who(n)} can help`, detail: bubbleName(n), href: toPost(n) };
    case 'photos': {
      const count = Number(n.detail) || 1;
      return {
        title: `${who(n)} added ${count === 1 ? 'a photo' : `${count} photos`} to ${n.event?.title ?? 'an album'}`,
        detail: bubbleName(n),
        href: n.bubble && n.event ? { pathname: '/front/[id]', params: { id: n.bubble.id, s: 'album', x: n.event.id } } : '/',
      };
    }
    case 'thread':
      return {
        title: `${who(n)} replied in a thread`,
        detail: bubbleName(n),
        href: toBubble(n),
      };
    case 'suggested':
      return {
        title: `${who(n)} wants to bring ${n.detail ?? 'a friend'} in`,
        detail: `${bubbleName(n)} · You decide`,
        href: n.bubble ? { pathname: '/bubble/[id]', params: { id: n.bubble.id } } : '/',
      };
    case 'suggestion_yes':
      return {
        title: `${n.detail ?? 'Your friend'} can join ${bubbleName(n)}`,
        detail: 'Send them the link',
        href: n.bubble ? { pathname: '/bring/[bubbleId]', params: { bubbleId: n.bubble.id } } : '/',
      };
    case 'birthday':
      return {
        title: `It’s ${who(n)}’s birthday tomorrow`,
        detail: 'Plan something?',
        href: n.actor ? { pathname: '/person/[userId]', params: { userId: n.actor.userId } } : '/',
      };
    case 'nudge':
      return { title: n.detail ?? 'You asked for a reminder', detail: 'You asked me to remind you', href: '/' };
    case 'game':
      return {
        title: `Today’s round is waiting in ${bubbleName(n)}`,
        detail: 'Play before the day ends',
        href: n.detail ? { pathname: '/game/[id]', params: { id: n.detail } } : '/',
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

/** Where a tapped push alert goes. Alerts carry only a kind and an id, so most open the matching list. */
export function pushDestination(data: unknown): Href | null {
  const { kind, bubbleId, eventId } = (data && typeof data === 'object' ? data : {}) as { kind?: unknown; bubbleId?: unknown; eventId?: unknown };
  switch (kind) {
    case 'message':
      return '/inbox';
    case 'chat':
      return typeof bubbleId === 'string' ? { pathname: '/front/[id]', params: { id: bubbleId } } : '/';
    case 'sunday':
      return typeof bubbleId === 'string' ? { pathname: '/sunday/[bubbleId]', params: { bubbleId } } : '/notifications';
    case 'lore':
      return typeof bubbleId === 'string' ? { pathname: '/front/[id]', params: { id: bubbleId, s: 'lore' } } : '/notifications';
    case 'bet_said':
    case 'bet_settled':
      return typeof bubbleId === 'string' ? { pathname: '/bets/[bubbleId]', params: { bubbleId } } : '/notifications';
    case 'down':
    case 'merge_yes':
    case 'game':
      return typeof bubbleId === 'string' ? { pathname: '/front/[id]', params: { id: bubbleId } } : '/notifications';
    case 'merge_popped':
      return typeof bubbleId === 'string' ? { pathname: '/merged/[mergeId]', params: { mergeId: bubbleId } } : '/notifications';
    case 'merge_ask':
    case 'merge_on':
    case 'invitation':
    case 'introduction':
      return '/';
    case 'cohost':
    case 'host_said':
    case 'door_open':
    case 'arrived':
    case 'thanks':
      return typeof eventId === 'string' ? { pathname: '/event/[eventId]', params: { eventId } } : '/notifications';
    case 'thread':
      return typeof bubbleId === 'string' ? { pathname: '/front/[id]', params: { id: bubbleId } } : '/notifications';
    case 'suggested':
      return typeof bubbleId === 'string' ? { pathname: '/bubble/[id]', params: { id: bubbleId } } : '/notifications';
    case 'suggestion_yes':
      return typeof bubbleId === 'string' ? { pathname: '/bring/[bubbleId]', params: { bubbleId } } : '/notifications';
    case 'birthday':
    case 'nudge':
      return '/notifications';
    case 'album':
      return typeof eventId === 'string' ? { pathname: '/album/[eventId]', params: { eventId } } : '/notifications';
    case 'connected':
    case 'matched':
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
