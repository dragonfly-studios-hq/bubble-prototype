import { schemas, toBubbleError, type Bubble, type Suggestion } from '@bubble/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { inviteLink } from '@/bubbles/rules';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Section } from '@/ui/Section';
import { SmallButton } from '@/ui/SmallButton';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

const STANDING: Record<Suggestion['status'], string> = {
  pending: 'Waiting for a host',
  approved: 'They’re in once they open your link',
  declined: 'Not this time',
  joined: 'They’re in, thanks to you',
};

/** A member suggests a friend by name, a host says yes, and the member sends the link, since they know them. */
export function SuggestFriend({ bubble }: { bubble: Bubble }) {
  const action = useAction();
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<Suggestion[]>([]);
  const request = useRequestId(`${name}|${why}`);

  const load = useCallback(async () => {
    try {
      setMade(await api.listSuggestions(bubble.id));
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, [bubble.id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useLive(['members', 'notifications'], load, bubble.id);

  async function suggest() {
    const parsed = schemas.friendName.safeParse(name);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Check their name and try again.');
      return;
    }
    setProblem(null);
    await action.run(async () => {
      setMade(await api.suggestFriend({ bubbleId: bubble.id, name: parsed.data, why, requestId: request.id }));
      setName('');
      setWhy('');
    });
  }

  const send = (friend: Suggestion) =>
    action.run(async () => {
      const { token } = await api.friendLink(friend.id);
      await Share.share({ message: `${friend.name}, come join ${bubble.name} on bubbled: ${inviteLink(token)}` });
    });

  const shown = problem ?? action.problem;
  return (
    <>
      <View style={styles.form}>
        <Field autoCapitalize="words" label="Who" maxLength={schemas.FRIEND_LIMITS.name} onChangeText={setName} placeholder="Sam" returnKeyType="next" value={name} />
        <Field label="Why they’d fit" maxLength={schemas.FRIEND_LIMITS.why} onChangeText={setWhy} onSubmitEditing={() => void suggest()} placeholder="Makes the best dumplings I know" returnKeyType="send" value={why} />
        {shown ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {shown}
          </Text>
        ) : null}
        <Button busy={action.busy} label="Ask the hosts" onPress={() => void suggest()} />
      </View>
      {made.length > 0 ? (
        <Section title="People you’ve suggested">
          {made.map((friend) => (
            <View key={friend.id} style={styles.row}>
              <View style={styles.words}>
                <Text style={styles.name}>{friend.name}</Text>
                <Text style={styles.line}>{friend.canSend ? 'A host said yes. The link is yours to send.' : STANDING[friend.status]}</Text>
              </View>
              {friend.canSend ? <SmallButton disabled={action.busy} label="Send link" name={`Send ${friend.name} the link`} onPress={() => void send(friend)} /> : null}
            </View>
          ))}
        </Section>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 },
  words: { flex: 1, gap: 2 },
  name: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  line: { color: colors.quiet, fontSize: 15, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 15 },
});
