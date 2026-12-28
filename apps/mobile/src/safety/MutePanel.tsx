import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';

/** Turns push alerts for one bubble off and on. Its notifications still collect in the inbox. */
export function MutePanel({ bubbleId }: { bubbleId: string }) {
  const [muted, setMuted] = useState<boolean | null>(null);
  const action = useAction();

  useEffect(() => {
    let live = true;
    api
      .listMutes()
      .then((ids) => live && setMuted(ids.includes(bubbleId)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bubbleId]);

  if (muted === null) return null;
  return (
    <Section
      title="Alerts"
      hint={muted ? 'Push alerts for this bubble are off. You’ll still see what’s new in your notifications.' : 'Get a push alert when something happens in this bubble.'}>
      <Button
        label={muted ? 'Turn alerts back on' : 'Mute this bubble'}
        variant="quiet"
        busy={action.busy}
        onPress={() =>
          void action.run(async () => {
            const ids = await api.setMute(bubbleId, !muted);
            setMuted(ids.includes(bubbleId));
          })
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
