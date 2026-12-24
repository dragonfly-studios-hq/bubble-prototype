import type { CatchUpItem } from '@bubble/shared';
import type { Href } from 'expo-router';

export type CatchUpLine = { headline: string; detail: string | null; href: Href };

/** What a Catch up item says and where it leads. Post text is never part of it; opening the post shows it. */
export function describeCatchUp(item: CatchUpItem): CatchUpLine {
  const who = item.actor.displayName;
  if (item.kind === 'event') {
    return { headline: `${who} created an event`, detail: item.title, href: { pathname: '/event/[eventId]', params: { eventId: item.id } } };
  }
  const href: Href = { pathname: '/post/[postId]', params: { postId: item.id } };
  switch (item.postKind) {
    case 'major_update':
      return { headline: `${who} shared a major update`, detail: null, href };
    case 'activity':
      return { headline: `${who} posted an activity`, detail: item.title, href };
    case 'update':
      return { headline: `${who} posted an update`, detail: null, href };
  }
}

export const unreadCatchUpLabel = (count: number) => (count === 1 ? '1 new item' : `${count} new items`);
