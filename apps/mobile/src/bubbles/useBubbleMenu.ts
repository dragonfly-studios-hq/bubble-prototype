import type { Bubble, Down } from '@bubble/shared';
import { useRouter } from 'expo-router';

import type { AddItem } from '@/chat/AddSheet';

/** What the plus in a bubble offers besides photos. A merge only lasts a night, so it leaves out what is meant to last. */
export function useBubbleMenu(bubble: Bubble | undefined, down: Down | null, setDown: (on: boolean) => void): AddItem[] {
  const router = useRouter();
  if (!bubble) return [];
  const params = { bubbleId: bubble.id };
  const merge = bubble.merge;
  return [
    { icon: 'calendar', label: 'Plan something', hint: 'You host', run: () => router.push({ pathname: '/new-event', params: merge ? { ...params, date: merge.night } : params }) },
    ...(merge ? [] : [{ icon: 'list.star', label: 'Add to the List', run: () => router.push({ pathname: '/add-to-list/[bubbleId]', params }) }]),
    { icon: 'hand.point.up.left', label: 'Call it', hint: 'A friendly bet', run: () => router.push({ pathname: '/call-it/[bubbleId]', params }) },
    ...(merge
      ? []
      : [
          down?.on
            ? { icon: 'moon.fill', label: 'I’m not down anymore', run: () => setDown(false) }
            : { icon: 'moon', label: 'Down tonight?', hint: 'Shows only if it’s mutual', run: () => setDown(true) },
        ]),
    ...(bubble.members.length > 2 ? [{ icon: 'person.2', label: 'Introduce two people', run: () => router.push('/introduce') }] : []),
    ...(!merge && bubble.role === 'admin' ? [{ icon: 'circlebadge.2', label: 'Merge with a bubble', hint: 'For one night', run: () => router.push({ pathname: '/merge/[bubbleId]', params }) }] : []),
  ];
}
