import { toBubbleError, type MergeAfter } from '@bubble/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { listNames } from '@/hosting/rules';
import { CoverButton } from '@/home/NextPlan';
import { api } from '@/lib/supabase';
import { PLAIN_LOOK } from '@/looks/looks';
import { PhotoWall } from '@/media/PhotoWall';
import { afterEyebrow, afterLine } from '@/merges/rules';
import { NightPage } from '@/titles/NightPage';
import { NightRow } from '@/titles/NightRow';
import { useAction } from '@/ui/useAction';
import { useNow } from '@/ui/useNow';

/** The morning after a merge: the photos, and quietly saying who you'd like to see again. */
export default function Merged() {
  const { mergeId } = useLocalSearchParams<{ mergeId: string }>();
  const router = useRouter();
  const now = useNow();
  const action = useAction();
  const [merge, setMerge] = useState<MergeAfter | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // People you matched with on this visit stay in the list, with a way to write to them.
  const [matched, setMatched] = useState<string[]>([]);

  const load = useCallback(() => {
    api
      .getMerge(mergeId)
      .then((found) => {
        setMerge(found);
        setProblem(null);
      })
      .catch((error) => setProblem(toBubbleError(error).message));
  }, [mergeId]);
  useEffect(load, [load]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!merge) {
    return (
      <NightPage bubble={{ id: mergeId, name: '', look: PLAIN_LOOK }} title={problem ? 'That didn’t load' : ''} line={problem ?? undefined} onClose={close} foot={problem ? <CoverButton label="Try again" onPress={load} /> : null}>
        {problem ? null : <ActivityIndicator color="#ffffff" />}
      </NightPage>
    );
  }

  const pick = (userId: string, on: boolean) =>
    void action.run(async () => {
      const { connected } = await api.pickFromMerge(mergeId, userId, on);
      setMerge((current) => current && { ...current, people: current.people.map((p) => (p.userId === userId ? { ...p, picked: on, connected: p.connected || connected } : p)) });
      if (connected) setMatched((current) => [...current, userId]);
    });
  const met = merge.people.filter((p) => !p.connected || matched.includes(p.userId));
  const known = merge.people.filter((p) => !met.includes(p));
  return (
    <NightPage bubble={merge.bubble} eyebrow={afterEyebrow(merge.night, now)} title={merge.bubble.name} line={afterLine(merge)} onClose={close}>
      {merge.photos.length > 0 ? <PhotoWall attachments={merge.photos} /> : null}
      {merge.choosing && met.length > 0 ? (
        <View style={styles.people}>
          <View style={styles.head}>
            <Text accessibilityRole="header" style={styles.title}>
              Who did you click with?
            </Text>
            <Text style={styles.small}>They only find out if they pick you too.</Text>
          </View>
          {met.map((person) => (
            <View key={person.userId} style={styles.person}>
              <View style={styles.who}>
                <NightRow person={person} line={person.displayName} note={person.connected ? 'It’s mutual' : person.from} />
              </View>
              {person.connected ? (
                <CoverButton label="Say hello" name={`Say hello to ${person.displayName}`} onPress={() => router.push({ pathname: '/messages/[userId]', params: { userId: person.userId } })} />
              ) : person.picked ? (
                <CoverButton label="✓ Picked" quiet name={`Take back picking ${person.displayName}`} disabled={action.busy} onPress={() => pick(person.userId, false)} />
              ) : (
                <CoverButton label="We clicked" name={`Pick ${person.displayName}`} quiet disabled={action.busy} onPress={() => pick(person.userId, true)} />
              )}
            </View>
          ))}
          {action.problem ? (
            <Text accessibilityRole="alert" style={styles.problem}>
              {action.problem}
            </Text>
          ) : null}
        </View>
      ) : null}
      {known.length > 0 ? <Text style={styles.small}>With {listNames(known.map((p) => p.displayName))}, who you already know.</Text> : null}
    </NightPage>
  );
}

const styles = StyleSheet.create({
  people: { gap: 10 },
  head: { gap: 3, paddingBottom: 4 },
  title: { color: '#ffffff', fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  small: { color: 'rgba(255,255,255,0.8)', fontSize: 15, lineHeight: 21 },
  person: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  who: { flex: 1 },
  problem: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
});
