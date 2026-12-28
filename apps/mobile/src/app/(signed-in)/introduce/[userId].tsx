import { schemas, toBubbleError, type IntroductionCandidate } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PersonRow } from '@/introductions/PersonRow';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';

/** The second person, then one line about why, which is what makes it an introduction rather than two names. */
export default function Introduce() {
  const { userId, name, among } = useLocalSearchParams<{ userId: string; name?: string; among?: string }>();
  const router = useRouter();
  const [people, setPeople] = useState<IntroductionCandidate[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [other, setOther] = useState<IntroductionCandidate | null>(null);
  const [why, setWhy] = useState('');
  const [sent, setSent] = useState(false);
  const send = useAction();
  const who = name ?? 'this person';

  useEffect(() => {
    let live = true;
    api
      .listIntroductionCandidates(userId)
      .then((list) => live && setPeople(list.filter((p) => !among || among.split(',').includes(p.userId))))
      .catch((error) => live && setProblem(toBubbleError(error).message));
    return () => {
      live = false;
    };
  }, [userId, among, attempt]);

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

  if (!other) {
    return (
      <SafeAreaView edges={['bottom']} style={styles.screen}>
        <FlatList
          data={people}
          keyExtractor={(person) => person.userId}
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          ListHeaderComponent={
            <Text accessibilityRole="header" style={styles.title}>
              Who should {who} meet?
            </Text>
          }
          ListEmptyComponent={<Text style={styles.copy}>Nobody else you know can be introduced to {who} right now.</Text>}
          renderItem={({ item }) => (
            <PersonRow
              person={item}
              detail={item.together ? 'Already in a bubble together' : undefined}
              label={`Introduce ${who} to ${item.displayName}${item.together ? '. Already in a bubble together' : ''}`}
              onPress={() => setOther(item)}
            />
          )}
        />
      </SafeAreaView>
    );
  }

  const introduce = () =>
    void send.run(async () => {
      await api.introduce(userId, other.userId, why);
      setSent(true);
    });

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={76} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
          <View style={styles.pair}>
            <Avatar initial={who.slice(0, 1).toUpperCase()} seed={userId} size={60} />
            <View style={styles.overlap}>
              <Avatar initial={other.displayName.slice(0, 1).toUpperCase()} seed={other.userId} size={60} />
            </View>
          </View>
          <Text accessibilityRole="header" style={[styles.title, styles.middle]}>
            {sent ? 'Now it’s up to them' : `${who}, meet ${other.displayName}`}
          </Text>
          {sent ? (
            <>
              <Text style={[styles.copy, styles.middle]}>If they both say yes, they get a conversation that opens with your words. We’ll tell you if it works out.</Text>
              <Button label="Done" onPress={() => (among ? router.dismiss(2) : router.dismissTo('/'))} />
            </>
          ) : (
            <>
              <View style={styles.ask}>
                <Text style={styles.label}>Why should they meet?</Text>
                <TextInput
                  accessibilityLabel="Why should they meet?"
                  autoFocus
                  maxLength={schemas.INTRODUCTION_WHY_MAX}
                  multiline
                  onChangeText={(text) => setWhy(text.replace(/\n/g, ' '))}
                  placeholder="You both think cilantro tastes like soap."
                  placeholderTextColor={colors.quiet}
                  style={styles.input}
                  value={why}
                />
                <Text style={styles.small}>They’ll both see this. A no stays private.</Text>
              </View>
              {send.problem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {send.problem}
                </Text>
              ) : null}
              <Button label="Introduce them" busy={send.busy} disabled={!why.trim()} onPress={introduce} />
              <Button label="Choose someone else" variant="quiet" disabled={send.busy} onPress={() => setOther(null)} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  flex: { flex: 1 },
  body: { gap: 14, padding: 20 },
  center: { backgroundColor: colors.canvas, flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  copy: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  title: { color: colors.ink, fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  middle: { textAlign: 'center' },
  pair: { flexDirection: 'row', justifyContent: 'center' },
  overlap: { marginLeft: -12 },
  ask: { gap: 8 },
  label: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  input: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1, color: colors.ink, fontSize: 19, lineHeight: 26, minHeight: 80, padding: 14, textAlignVertical: 'top' },
  small: { color: colors.quiet, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 15 },
});
