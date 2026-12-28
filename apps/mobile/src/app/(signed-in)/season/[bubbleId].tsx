import { toBubbleError, type Season } from '@bubble/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { CoverButton } from '@/home/NextPlan';
import { api } from '@/lib/supabase';
import { NightPage } from '@/titles/NightPage';
import { NightRow } from '@/titles/NightRow';
import { SeasonMarks } from '@/titles/SeasonMarks';
import { byHolder, metLine, seasonName } from '@/titles/rules';

/** Eight weeks on one page: how often you got together, and who ended up with what. */
export default function SeasonPage() {
  const { bubbleId, number } = useLocalSearchParams<{ bubbleId: string; number: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const { session } = useAuth();
  const [season, setSeason] = useState<Season | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .listSeasons(bubbleId)
      .then((all) => {
        const found = all.find((s) => s.number === Number(number));
        setSeason(found ?? null);
        setProblem(found ? null : 'That season isn’t here any more.');
      })
      .catch((error) => setProblem(toBubbleError(error).message));
  }, [bubbleId, number]);
  useEffect(load, [load]);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  const userId = session?.user.id;
  if (!bubble || !userId) return <Redirect href="/" />;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!season) {
    return (
      <NightPage bubble={bubble} title={problem ? 'That didn’t load' : ''} line={problem ?? undefined} onClose={close} foot={problem ? <CoverButton label="Try again" onPress={load} /> : null}>
        {problem ? null : <ActivityIndicator color="#ffffff" />}
      </NightPage>
    );
  }
  return (
    <NightPage bubble={bubble} eyebrow={bubble.name} title={seasonName(season.number)} line={`${metLine(season.marks)}.`} onClose={close}>
      <SeasonMarks bubble={bubble} marks={season.marks} night size={38} />
      <View style={styles.stats}>
        <Stat n={season.gatherings} label={season.gatherings === 1 ? 'get-together' : 'get-togethers'} />
        {season.photos > 0 ? <Stat n={season.photos} label={season.photos === 1 ? 'photo' : 'photos'} /> : null}
      </View>
      {season.titles.length > 0 ? (
        <View style={styles.rows}>
          {byHolder(season.titles).map(({ person, names }) => (
            <NightRow key={person.userId} person={person} line={person.userId === userId ? 'You' : person.displayName} note={names} />
          ))}
        </View>
      ) : null}
    </NightPage>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View accessible style={styles.stat}>
      <Text style={styles.number}>{n}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 36 },
  stat: { gap: 0 },
  number: { color: '#ffffff', fontSize: 40, fontWeight: '700', letterSpacing: -1 },
  label: { color: 'rgba(255,255,255,0.86)', fontSize: 15 },
  rows: { gap: 8 },
});
