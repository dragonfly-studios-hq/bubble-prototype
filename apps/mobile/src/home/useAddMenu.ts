import type { Bubble } from '@bubble/shared';
import { toBubbleError } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { ActionSheetIOS, Alert } from 'react-native';

import { extractInviteToken } from '@/auth/invite';
import { lasting } from '@/merges/rules';
import { api } from '@/lib/supabase';

/** Everything you can start, behind the one plus on Home. */
export function useAddMenu(bubbles: Bubble[], refresh: () => Promise<unknown>) {
  const router = useRouter();

  async function join(text: string | undefined) {
    const token = extractInviteToken(text ?? '');
    if (!token) {
      Alert.alert('That isn’t an invite link', 'Copy the whole link you were sent and try again.');
      return;
    }
    try {
      const { bubbleId } = await api.joinWithLink(token);
      await refresh();
      router.push({ pathname: '/feed/[id]', params: { id: bubbleId } });
    } catch (error) {
      Alert.alert('Couldn’t join', toBubbleError(error).message);
    }
  }

  const askForLink = () =>
    Alert.prompt('Join a bubble', 'Paste the invite link you were sent.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Join', onPress: (text?: string) => void join(text) },
    ]);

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
      ...(lasting(bubbles).length > 0 ? [{ label: 'Post an update', run: () => router.push('/new-post') }] : []),
      { label: 'Message someone', run: () => router.push('/messages/new') },
      ...(new Set(bubbles.flatMap((b) => b.members.map((m) => m.userId))).size > 2 ? [{ label: 'Introduce two people', run: () => router.push('/introduce') }] : []),
      { label: 'Create a bubble', run: () => router.push('/create-bubble') },
      { label: 'Join with a link', run: askForLink },
    ];
    ActionSheetIOS.showActionSheetWithOptions({ options: [...actions.map((a) => a.label), 'Cancel'], cancelButtonIndex: actions.length }, (index) => actions[index]?.run());
  }

  return { open, plan, askForLink };
}
