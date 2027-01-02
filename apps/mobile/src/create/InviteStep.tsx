import type { Contact } from '@bubble/shared';
import { useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConnectionPicker } from '@/bubbles/ConnectionPicker';
import { inviteLink } from '@/bubbles/rules';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { inviteAll, type Failed } from './bubble';

type Props = { bubbleId: string; bubbleName: string; onDone(): void };

/**
 * The last step, once the bubble exists: send invitations to your connections, or make a link and share it anywhere.
 * A link works for one person, so each tap makes a new one. What goes wrong is said here, and can be tried again.
 */
export function InviteStep({ bubbleId, bubbleName, onDone }: Props) {
  const inset = useSafeAreaInsets();
  const sending = useAction();
  const linking = useAction();
  const [chosen, setChosen] = useState<ReadonlyMap<string, Contact>>(new Map());
  const [invited, setInvited] = useState(0);
  const [failed, setFailed] = useState<Failed[]>([]);

  function toggle(person: Contact) {
    setChosen((current) => {
      const next = new Map(current);
      if (!next.delete(person.userId)) next.set(person.userId, person);
      return next;
    });
  }

  const send = () =>
    void sending.run(async () => {
      const sent = await inviteAll(bubbleId, [...chosen.values()]);
      setInvited((n) => n + sent.invited);
      setFailed(sent.failed);
      // Those who got theirs leave the list; the ones who didn't stay picked, ready for another try.
      setChosen(new Map(sent.failed.map((f) => [f.person.userId, f.person])));
    });

  const share = () =>
    void linking.run(async () => {
      const { token } = await api.createInviteLink(bubbleId);
      await Share.share({ message: `Join ${bubbleName} on bubbled: ${inviteLink(token)}` });
    });

  const problem = sending.problem ?? linking.problem;

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.body} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ConnectionPicker locked={sending.busy} onToggle={toggle} selected={chosen} />
        {invited > 0 ? (
          <Text style={styles.good}>
            Invited {invited} {invited === 1 ? 'person' : 'people'}. They’ll see it the next time they open the app.
          </Text>
        ) : null}
        {failed.map((f) => (
          <Text key={f.person.userId} accessibilityRole="alert" style={styles.error}>
            Couldn’t invite {f.person.displayName}: {f.message}
          </Text>
        ))}
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
        <View style={styles.link}>
          <Text style={styles.linkTitle}>Not on your connections?</Text>
          <Text style={styles.linkCopy}>Make a link and send it over Messages, WhatsApp or anywhere else. It works once and lasts 7 days.</Text>
          <Button label="Share invite link" variant="soft" busy={linking.busy} onPress={share} />
        </View>
      </ScrollView>
      <View style={[styles.actions, { paddingBottom: Math.max(inset.bottom, 14) }]}>
        {chosen.size > 0 ? <Button label={`Send invites (${chosen.size})`} busy={sending.busy} onPress={send} /> : null}
        <Button label={chosen.size > 0 ? 'Skip for now' : 'Done'} variant={chosen.size > 0 ? 'quiet' : 'primary'} onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 16, paddingBottom: 16, paddingHorizontal: 20 },
  link: { backgroundColor: colors.wash, borderRadius: 24, gap: 8, padding: 18 },
  linkTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  linkCopy: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  good: { color: colors.good, fontSize: 15, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 15 },
  actions: { gap: 4, paddingHorizontal: 20, paddingTop: 10 },
});
