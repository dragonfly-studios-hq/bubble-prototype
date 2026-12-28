import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { api } from '@/lib/supabase';
import { askedWhen } from '@/questions/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { Segments } from '@/ui/Segments';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

type Kind = 'who' | 'either';

/** A member's own question for the bubble. It waits its turn and goes out on the next free day. */
export default function WriteQuestion() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const action = useAction();
  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  // With two people, a question about a friend only has one real answer.
  const canAskWho = (bubble?.members.length ?? 0) > 2;
  const [picked, setPicked] = useState<Kind>('who');
  const kind = canAskWho ? picked : 'either';
  const [prompt, setPrompt] = useState('');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const request = useRequestId(JSON.stringify([kind, prompt, a, b]));
  if (!bubble) return <Redirect href="/" />;

  const complete = prompt.trim() !== '' && (kind === 'who' || (a.trim() !== '' && b.trim() !== ''));
  const send = () =>
    void action.run(async () => {
      const draft = { bubbleId, prompt, requestId: request.id };
      const { ahead } = await api.writeQuestion(kind === 'who' ? { kind, ...draft } : { kind, a, b, ...draft });
      router.back();
      Alert.alert('Your question is in', askedWhen(ahead));
    });

  return (
    <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={styles.screen}>
      {canAskWho ? (
        <Segments<Kind>
          label="How people answer"
          options={[
            { key: 'who', label: 'Pick a friend' },
            { key: 'either', label: 'Pick one of two' },
          ]}
          value={kind}
          onChange={setPicked}
        />
      ) : null}
      <Field
        label="Your question"
        maxLength={120}
        multiline
        onChangeText={setPrompt}
        placeholder={kind === 'who' ? 'Who would lose their passport first?' : 'Where are we going this summer?'}
        value={prompt}
      />
      {kind === 'either' ? (
        <View style={styles.pair}>
          <Field label="First choice" maxLength={80} onChangeText={setA} value={a} />
          <Field label="Second choice" maxLength={80} onChangeText={setB} value={b} />
        </View>
      ) : null}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <Button label={`Ask ${bubble.name}`} busy={action.busy} disabled={!complete} onPress={send} />
      <Text style={styles.note}>Everyone sees that you asked. Keep it kind.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  // Room to scroll the button clear of the keyboard on a small phone.
  body: { gap: 18, padding: 16, paddingBottom: 280 },
  pair: { gap: 14 },
  error: { color: colors.danger, fontSize: 15 },
  note: { color: colors.quiet, fontSize: 14, textAlign: 'center' },
});
