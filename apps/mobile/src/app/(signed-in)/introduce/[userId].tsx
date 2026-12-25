import { toBubbleError, type IntroductionCandidate } from '@bubble/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';

type Load = { status: 'loading' } | { status: 'error'; problem: string } | { status: 'ready'; people: IntroductionCandidate[] };

/** Pick one of your connections to introduce to the person whose conversation you came from. */
export default function Introduce() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const send = useAction();
  const who = name ?? 'this person';

  useEffect(() => {
    let live = true;
    api
      .listIntroductionCandidates(userId)
      .then((people) => live && setLoad({ status: 'ready', people }))
      .catch((error) => live && setLoad({ status: 'error', problem: toBubbleError(error).message }));
    return () => {
      live = false;
    };
  }, [userId, attempt]);

  function choose(other: IntroductionCandidate) {
    Alert.alert(`Introduce ${other.displayName} to ${who}?`, 'Each of them gets a request and is only connected if they both accept.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Introduce',
        onPress: () =>
          void send.run(async () => {
            await api.introduce(userId, other.userId);
            Alert.alert('Introduction sent', 'They’ll each see it under Introductions on Home.');
            router.back();
          }),
      },
    ]);
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: 'Introduce' }} />
      {load.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} size="large" />
        </View>
      ) : load.status === 'error' ? (
        <View style={styles.center}>
          <Text style={styles.copy}>{load.problem}</Text>
          <Button
            label="Try again"
            onPress={() => {
              setLoad({ status: 'loading' });
              setAttempt((n) => n + 1);
            }}
          />
        </View>
      ) : (
        <FlatList
          data={load.people}
          keyExtractor={(person) => person.userId}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          ListHeaderComponent={
            <>
              <Text style={styles.copy}>Who would you like to introduce to {who}?</Text>
              {send.problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {send.problem}
                </Text>
              ) : null}
            </>
          }
          ListEmptyComponent={<Text style={styles.copy}>None of your other connections can be introduced to {who} right now.</Text>}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Introduce ${item.displayName} to ${who}`}
              disabled={send.busy}
              onPress={() => choose(item)}
              style={({ pressed }) => [styles.row, (pressed || send.busy) && styles.pressed]}>
              <Text style={styles.name}>{item.displayName}</Text>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  list: { gap: 10, padding: 20 },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  copy: { color: colors.quiet, fontSize: 18, paddingVertical: 12 },
  error: { color: colors.danger, fontSize: 15 },
  row: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, padding: 16 },
  pressed: { opacity: 0.7 },
  name: { color: colors.ink, fontSize: 18, fontWeight: '600' },
});
