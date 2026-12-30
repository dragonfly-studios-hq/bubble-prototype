import { toBubbleError } from '@bubble/shared';
import { useEffect } from 'react';
import { Alert, Pressable } from 'react-native';

import { useHome } from '@/home/useHome';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** Pins the bubble to the front of Home, or takes it off again. Top right of the front page. */
export function PinButton({ bubbleId }: { bubbleId: string }) {
  const { home, refresh, setPins } = useHome();
  useEffect(() => void refresh(), [refresh]);
  const pinned = home?.pins.some((pin) => pin.id === bubbleId) ?? false;

  async function toggle() {
    try {
      setPins(await api.setPin(bubbleId, !pinned));
    } catch (error) {
      Alert.alert(pinned ? 'Couldn’t unpin it' : 'Couldn’t pin it', toBubbleError(error).message);
    }
  }

  return (
    <Pressable
      accessibilityLabel={pinned ? 'Unpin' : 'Pin to the front'}
      accessibilityRole="button"
      accessibilityState={{ selected: pinned }}
      disabled={!home}
      hitSlop={8}
      onPress={() => void toggle()}>
      <Icon name={pinned ? 'pin.fill' : 'pin'} size={24} color={pinned ? colors.ink : colors.quiet} />
    </Pressable>
  );
}
