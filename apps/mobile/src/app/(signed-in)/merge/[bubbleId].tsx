import { schemas, toBubbleError, type Contact } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { DateRow, tomorrow } from '@/events/PickerRows';
import { deviceTimeZone } from '@/events/rules';
import { PersonRow } from '@/introductions/PersonRow';
import { api } from '@/lib/supabase';
import { nightWords } from '@/merges/rules';
import { useMerges } from '@/merges/useMerges';
import { contactDetail, filterContacts } from '@/messages/rules';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { SmallButton } from '@/ui/SmallButton';
import { useAction } from '@/ui/useAction';
import { useNow } from '@/ui/useNow';
import { useRequestId } from '@/ui/useRequestId';

const SEARCH_FROM = 9;

/** Ask a friend to bring one of their bubbles for a night. They pick which, and everyone in both decides for themselves. */
export default function Merge() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const now = useNow();
  const { merges, refresh } = useMerges();
  const [people, setPeople] = useState<Contact[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [friend, setFriend] = useState<Contact | null>(null);
  const [night, setNight] = useState(tomorrow);
  const [words, setWords] = useState('');
  const [sent, setSent] = useState(false);
  const action = useAction();
  const request = useRequestId(JSON.stringify([friend?.userId, night, words]));

  useEffect(() => {
    let live = true;
    api
      .listContacts()
      .then((contacts) => live && setPeople(contacts.filter((c) => !c.blockedByMe)))
      .catch((error) => live && setProblem(toBubbleError(error).message));
    return () => {
      live = false;
    };
  }, [attempt]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble || bubble.role !== 'admin' || bubble.merge) return <Redirect href="/" />;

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

  if (!friend) {
    const asked = merges.sent.filter((ask) => ask.bubbleId === bubbleId);
    return (
      <FlatList
        data={filterContacts(people, query)}
        keyExtractor={(person) => person.userId}
        contentContainerStyle={styles.body}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={styles.screen}
        ListHeaderComponent={
          <View style={styles.head}>
            {asked.map((ask) => (
              <View key={ask.id} style={styles.asked}>
                <Text style={styles.askedText}>
                  {ask.declined ? `${ask.to.displayName} can’t make it ${nightWords(ask.night, now)}.` : `Waiting for ${ask.to.displayName}, for ${nightWords(ask.night, now).replace(/^on /, '')}.`}
                </Text>
                {ask.declined ? null : (
                  <SmallButton
                    label="Take it back"
                    name={`Take back asking ${ask.to.displayName}`}
                    quiet
                    disabled={action.busy}
                    onPress={() =>
                      void action.run(async () => {
                        await api.withdrawMerge(ask.id);
                        await refresh();
                      }, () => void refresh())
                    }
                  />
                )}
              </View>
            ))}
            {action.problem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {action.problem}
              </Text>
            ) : null}
            <Text accessibilityRole="header" style={styles.title}>
              Whose friends should {bubble.name} meet?
            </Text>
            <Text style={styles.copy}>Two bubbles share one chat for a night. At noon the next day it pops, and everyone keeps the photos.</Text>
            {people.length >= SEARCH_FROM ? <Field label="Search people" autoCapitalize="none" onChangeText={setQuery} placeholder="Name or bubble" value={query} /> : null}
          </View>
        }
        ListEmptyComponent={<Text style={styles.copy}>{people.length === 0 ? 'Once you know someone here with a bubble of their own, you can merge.' : 'No one matches that.'}</Text>}
        renderItem={({ item }) => <PersonRow person={item} detail={contactDetail(item)} label={`Ask ${item.displayName}`} onPress={() => setFriend(item)} />}
      />
    );
  }

  if (sent) {
    return (
      <View style={styles.center}>
        <Text accessibilityRole="header" style={styles.title}>
          Now it’s up to {friend.displayName}
        </Text>
        <Text style={styles.copy}>They pick which of their bubbles to bring. After that, everyone in both decides whether to come.</Text>
        <Button label="Done" onPress={() => router.back()} />
      </View>
    );
  }

  const ask = () =>
    void action.run(async () => {
      await api.askMerge({ bubbleId, userId: friend.userId, night, words, timeZone: deviceTimeZone(), requestId: request.id });
      setSent(true);
    });
  return (
    <ScrollView contentContainerStyle={[styles.body, styles.form]} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        {bubble.name} and {friend.displayName}’s friends
      </Text>
      <DateRow label="Which night" value={night} onChange={setNight} />
      <Field label="Say why (optional)" maxLength={schemas.MERGE_LIMITS.words} multiline onChangeText={(text) => setWords(text.replace(/\n/g, ' '))} placeholder="Our quiz team needs a rival." value={words} />
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <Button label={`Ask ${friend.displayName}`} busy={action.busy} onPress={ask} />
      <Button label="Choose someone else" variant="plain" disabled={action.busy} onPress={() => setFriend(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { padding: 20 },
  // Room to scroll the button clear of the keyboard on a small phone.
  form: { gap: 18, paddingBottom: 280 },
  head: { gap: 12, paddingBottom: 10 },
  asked: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 18, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  askedText: { color: colors.ink, flex: 1, fontSize: 16, lineHeight: 21 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  center: { backgroundColor: colors.canvas, flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  error: { color: colors.danger, fontSize: 15 },
});
