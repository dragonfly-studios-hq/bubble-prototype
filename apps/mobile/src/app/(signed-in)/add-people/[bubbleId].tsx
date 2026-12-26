import { toBubbleError, type InviteCandidate } from '@bubble/shared';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';

type Load = { status: 'loading' } | { status: 'error'; problem: string } | { status: 'ready'; people: InviteCandidate[] };

/** A host picks people they are connected to and invites them; each one answers from their own Invitations. */
export default function AddPeople() {
  const { bubbleId, name } = useLocalSearchParams<{ bubbleId: string; name?: string }>();
  const { refresh } = useAccount();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [invited, setInvited] = useState<string | null>(null);
  const send = useAction();
  const where = name ?? 'this bubble';

  useEffect(() => {
    let live = true;
    api
      .listInviteCandidates(bubbleId)
      .then((people) => live && setLoad({ status: 'ready', people }))
      .catch((error) => live && setLoad({ status: 'error', problem: toBubbleError(error).message }));
    return () => {
      live = false;
    };
  }, [bubbleId, attempt]);

  function choose(person: InviteCandidate) {
    Alert.alert(`Invite ${person.displayName} to ${where}?`, 'They’ll see it under Invitations and can accept or decline.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Invite',
        onPress: () =>
          void send.run(
            async () => {
              await api.inviteConnection(bubbleId, person.userId);
              setInvited(person.displayName);
              setLoad((current) => (current.status === 'ready' ? { status: 'ready', people: current.people.filter((p) => p.userId !== person.userId) } : current));
              await refresh();
            },
            // They may have been invited or joined since this list loaded.
            (error) => {
              if (error.code === 'already_invited' || error.code === 'already_member' || error.code === 'not_found') setAttempt((n) => n + 1);
            },
          ),
      },
    ]);
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: 'Add people' }} />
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
              <Text style={styles.copy}>Invite people you’re connected with to {where}.</Text>
              {invited ? <Text style={styles.copy}>Invited {invited}.</Text> : null}
              {send.problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {send.problem}
                </Text>
              ) : null}
            </>
          }
          ListEmptyComponent={<Text style={styles.copy}>None of your connections are left to invite. Share an invite link to bring in someone new.</Text>}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Invite ${item.displayName}`}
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
