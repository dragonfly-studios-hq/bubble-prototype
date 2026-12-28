import { toBubbleError, type Contact } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PersonRow } from '@/introductions/PersonRow';
import { api } from '@/lib/supabase';
import { contactDetail, filterContacts } from '@/messages/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';

const SEARCH_FROM = 9;

/** The first of two people to introduce. `among` keeps it to the guests of one get-together. */
export default function IntroduceFirst() {
  const { among } = useLocalSearchParams<{ among?: string }>();
  const router = useRouter();
  const [people, setPeople] = useState<Contact[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let live = true;
    api
      .listContacts()
      .then((contacts) => live && setPeople(contacts.filter((c) => !c.blockedByMe && (!among || among.split(',').includes(c.userId)))))
      .catch((error) => live && setProblem(toBubbleError(error).message));
    return () => {
      live = false;
    };
  }, [among, attempt]);

  if (!people) {
    return (
      <View style={styles.center}>
        {problem ? (
          <>
            <Text style={styles.copy}>{problem}</Text>
            <Button
              label="Try again"
              onPress={() => {
                setProblem(null);
                setAttempt((n) => n + 1);
              }}
            />
          </>
        ) : (
          <ActivityIndicator color={colors.brand} size="large" />
        )}
      </View>
    );
  }
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <FlatList
        data={filterContacts(people, query)}
        keyExtractor={(person) => person.userId}
        contentContainerStyle={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.head}>
            <Text accessibilityRole="header" style={styles.title}>
              Who should meet someone?
            </Text>
            {people.length >= SEARCH_FROM ? <Field label="Search people" autoCapitalize="none" onChangeText={setQuery} placeholder="Name or bubble" value={query} /> : null}
          </View>
        }
        ListEmptyComponent={<Text style={styles.copy}>{people.length === 0 ? 'Once you know two people here, you can introduce them.' : 'No one matches that.'}</Text>}
        renderItem={({ item }) => (
          <PersonRow
            person={item}
            detail={contactDetail(item)}
            label={`${item.displayName}, ${contactDetail(item, ', ')}`}
            onPress={() => router.push({ pathname: '/introduce/[userId]', params: { userId: item.userId, name: item.displayName, ...(among ? { among } : {}) } })}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  list: { padding: 20 },
  head: { gap: 14, paddingBottom: 10 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  center: { backgroundColor: colors.canvas, flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
});
