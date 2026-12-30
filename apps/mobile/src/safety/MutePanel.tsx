import type { MuteState } from '@bubble/shared';
import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { api } from '@/lib/supabase';
import { chooseMute } from '@/safety/chooseMute';
import { mutedUntil } from '@/safety/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';

/** The one control for push alerts from a bubble: mute for a while, or until you turn it back on. Its notifications still collect in the inbox. */
export function MutePanel({ bubbleId }: { bubbleId: string }) {
  const [mute, setMute] = useState<MuteState | null>(null);
  const action = useAction();

  useEffect(() => {
    let live = true;
    api
      .getMute(bubbleId)
      .then((state) => live && setMute(state))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bubbleId]);

  if (mute === null) return null;

  function choose() {
    chooseMute((hours) => void action.run(async () => setMute(await api.muteBubble(bubbleId, hours))));
  }

  const until = mutedUntil(mute.until);
  return (
    <Section
      title="Alerts"
      hint={mute.muted ? `Push alerts for this bubble are off${until ? ` ${until}` : ''}. You’ll still see what’s new in your notifications.` : 'Get a push alert when something happens in this bubble.'}>
      <Button
        label={mute.muted ? 'Turn alerts back on' : 'Mute this bubble'}
        variant="quiet"
        busy={action.busy}
        onPress={
          mute.muted
            ? () =>
                void action.run(async () => {
                  await api.setMute(bubbleId, false);
                  setMute({ muted: false, until: null });
                })
            : choose
        }
      />
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 15 },
});
