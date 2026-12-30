import { schemas, type BetHours } from '@bubble/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { TIMES } from '@/bets/rules';
import { Chips } from '@/feed/Chips';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';
import { useRequestId } from '@/ui/useRequestId';

const { claim: maxClaim, stake: maxStake } = schemas.BET_LIMITS;

/** Call something before it happens. It lands in the chat, where everyone picks a side. */
export default function CallIt() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const action = useAction();
  const [claim, setClaim] = useState('');
  const [stake, setStake] = useState('');
  const [time, setTime] = useState<`${BetHours}`>('24');
  const request = useRequestId(JSON.stringify([claim, stake, time]));
  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble) return <Redirect href="/" />;

  const call = () =>
    void action.run(async () => {
      await api.callBet({ bubbleId, claim, stake, hours: Number(time) as BetHours, requestId: request.id });
      router.dismissTo({ pathname: '/front/[id]', params: { id: bubbleId } });
    });

  return (
    <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={styles.screen}>
      <Field label="What’s going to happen?" maxLength={maxClaim} multiline onChangeText={(text) => setClaim(text.replace(/\n/g, ' '))} placeholder="Dev will be late" value={claim} />
      <Field label="What does the loser do?" maxLength={maxStake} onChangeText={setStake} placeholder="Loser brings dessert" value={stake} />
      <View style={styles.time}>
        <Text style={styles.label}>How long to pick a side</Text>
        <Chips<`${BetHours}`> label="How long to pick a side" options={TIMES} value={time} onChange={setTime} />
      </View>
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <Button label="Call it" busy={action.busy} disabled={!claim.trim()} onPress={call} />
      <Text style={styles.note}>You’re on yes. Bragging rights only, never money.</Text>
      <Button label="See all bets" variant="plain" onPress={() => router.push({ pathname: '/bets/[bubbleId]', params: { bubbleId } })} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  // Room to scroll the button clear of the keyboard on a small phone.
  body: { gap: 18, padding: 16, paddingBottom: 280 },
  time: { gap: 8 },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  error: { color: colors.danger, fontSize: 15 },
  note: { color: colors.quiet, fontSize: 14, textAlign: 'center' },
});
