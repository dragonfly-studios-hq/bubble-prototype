import { toBubbleError, type Contact } from '@bubble/shared';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { contactDetail, filterContacts } from '@/messages/rules';

type Load = { status: 'loading' } | { status: 'ready'; contacts: Contact[] } | { status: 'error'; problem: string };

export default function NewMessage() {
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    api
      .listContacts()
      .then((contacts) => live && setLoad({ status: 'ready', contacts }))
      .catch((error) => live && setLoad({ status: 'error', problem: toBubbleError(error).message }));
    return () => {
      live = false;
    };
  }, [attempt]);

  const people = load.status === 'ready' ? filterContacts(load.contacts, query) : [];
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: 'New message' }} />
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
          data={people}
          keyExtractor={(person) => person.userId}
          contentContainerStyle={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={<Field label="Search people" autoCapitalize="none" onChangeText={setQuery} placeholder="Name or bubble" value={query} />}
          ListEmptyComponent={
            <Text style={styles.copy}>
              {load.contacts.length === 0 ? 'You can message people you’re connected with: anyone who shares a bubble with you, or who was introduced to you. Join or create a bubble first.' : 'No one matches that.'}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Message ${item.displayName}, ${contactDetail(item, ', ')}`}
              onPress={() => router.replace({ pathname: '/messages/[userId]', params: { userId: item.userId } })}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Text style={styles.name}>{item.displayName}</Text>
              <Text numberOfLines={1} style={styles.bubbles}>
                {contactDetail(item)}
                {item.blockedByMe ? ' · Blocked' : ''}
              </Text>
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
  row: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 2, padding: 16 },
  pressed: { opacity: 0.7 },
  name: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  bubbles: { color: colors.quiet, fontSize: 15 },
});
