import { toBubbleError } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { extractInviteToken } from '@/auth/invite';
import { api } from '@/lib/supabase';

/** Asks for an invite link and joins the bubble it is for. */
export function useJoinLink() {
  const router = useRouter();
  const { refresh } = useAccount();

  async function join(text: string | undefined) {
    const token = extractInviteToken(text ?? '');
    if (!token) {
      Alert.alert('That isn’t an invite link', 'Copy the whole link you were sent and try again.');
      return;
    }
    try {
      const { bubbleId } = await api.joinWithLink(token);
      await refresh();
      router.replace({ pathname: '/front/[id]', params: { id: bubbleId } });
    } catch (error) {
      Alert.alert('Couldn’t join', toBubbleError(error).message);
    }
  }

  const askForLink = () =>
    Alert.prompt('Join a bubble', 'Paste the invite link you were sent.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Join', onPress: (text?: string) => void join(text) },
    ]);

  return askForLink;
}
