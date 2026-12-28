import type { Bubble } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { ActionSheetIOS } from 'react-native';

import { lasting } from '@/merges/rules';

/** Everything you can start inside your bubbles, behind the plus on Home. Creating and joining have their own card. */
export function useAddMenu(bubbles: Bubble[]) {
  const router = useRouter();

  const planIn = (bubbleId: string) => router.push({ pathname: '/new-event', params: { bubbleId } });

  function plan() {
    if (bubbles.length === 1) return planIn(bubbles[0]!.id);
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Plan with which bubble?', options: [...bubbles.map((b) => b.name), 'Cancel'], cancelButtonIndex: bubbles.length }, (index) => {
      const bubble = bubbles[index];
      if (bubble) planIn(bubble.id);
    });
  }

  function open() {
    const actions = [
      ...(bubbles.length > 0 ? [{ label: 'Make a plan', run: plan }] : []),
      ...(lasting(bubbles).length > 0 ? [{ label: 'Spill the tea', run: () => router.push('/new-post') }] : []),
      { label: 'Message someone', run: () => router.push('/messages/new') },
      ...(new Set(bubbles.flatMap((b) => b.members.map((m) => m.userId))).size > 2 ? [{ label: 'Introduce two people', run: () => router.push('/introduce') }] : []),
    ];
    ActionSheetIOS.showActionSheetWithOptions({ options: [...actions.map((a) => a.label), 'Cancel'], cancelButtonIndex: actions.length }, (index) => actions[index]?.run());
  }

  return { open, plan };
}
