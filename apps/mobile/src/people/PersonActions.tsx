import type { PersonPage, ReportTarget } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { api } from '@/lib/supabase';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { InfoButton } from '@/ui/InfoButton';
import { useAction } from '@/ui/useAction';
import { inviteBubbles } from './rules';

type Props = { person: PersonPage; onChanged(): Promise<void> | void };

const MUTE_HELP = 'You stop getting notifications about what they do. You still see their posts, and they are not told. Unmute any time.';

/** What you can do about this person: invite them somewhere, quiet them, block them, or report them. */
export function PersonActions({ person, onChanged }: Props) {
  const router = useRouter();
  const { account } = useAccount();
  const action = useAction();
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const name = person.displayName;
  const places = inviteBubbles(person, account?.bubbles ?? []);
  const [invited, setInvited] = useState<string | null>(null);

  function invite() {
    const send = (bubbleId: string, bubbleName: string) =>
      void action.run(async () => {
        await api.inviteConnection(bubbleId, person.userId);
        setInvited(bubbleName);
      });
    if (places.length === 1) return send(places[0]!.id, places[0]!.name);
    Alert.alert(`Invite ${name} to…`, 'They’ll see the invitation and can say yes or no.', [
      ...places.slice(0, 8).map((b) => ({ text: b.name, onPress: () => send(b.id, b.name) })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  const mute = () =>
    void action.run(async () => {
      await api.setPersonMute(person.userId, !person.mutedByMe);
      await onChanged();
    });

  const block = () =>
    Alert.alert(`Block ${name}?`, 'Neither of you will be able to send new messages, and you won’t see each other’s pages. They won’t be told you blocked them. You can unblock from Messages.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () =>
          void action.run(async () => {
            await api.setBlock(person.userId, true);
            router.back();
          }),
      },
    ]);

  return (
    <View style={styles.wrap}>
      {places.length > 0 ? <Button label={invited ? `Invited to ${invited}` : `Invite ${name} to a bubble`} variant="soft" busy={action.busy} disabled={invited !== null && places.length === 1} onPress={invite} /> : null}
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button label={person.mutedByMe ? `Unmute ${name}` : `Mute ${name}`} variant="quiet" busy={action.busy} onPress={mute} />
        </View>
        <InfoButton title="Mute" message={MUTE_HELP} />
      </View>
      <Button label={`Block ${name}`} variant="danger" disabled={action.busy} onPress={block} />
      <Button label={`Report ${name}`} variant="danger" disabled={action.busy} onPress={() => setReporting({ personId: person.userId })} />
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  grow: { flex: 1 },
  error: { color: colors.danger, fontSize: 15 },
});
