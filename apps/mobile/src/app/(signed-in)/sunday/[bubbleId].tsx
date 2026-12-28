import { toBubbleError, type Sunday } from '@bubble/shared';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { deviceTimeZone } from '@/events/rules';
import { CoverButton } from '@/home/NextPlan';
import { api } from '@/lib/supabase';
import { NightPage } from '@/titles/NightPage';
import { NightRow } from '@/titles/NightRow';
import { SeasonMarks } from '@/titles/SeasonMarks';
import { becauseLine, byHolder, movesFor, seasonName, sundayHeadline, togetherLine } from '@/titles/rules';

/** Sunday at seven: who took what from whom, and how the week went. */
export default function SundayResults() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const { session } = useAuth();
  const [sunday, setSunday] = useState<Sunday | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .getSunday(bubbleId, deviceTimeZone())
      .then((found) => {
        setSunday(found);
        setProblem(null);
      })
      .catch((error) => setProblem(toBubbleError(error).message));
  }, [bubbleId]);
  useEffect(load, [load]);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  const userId = session?.user.id;
  if (!bubble || !userId) return <Redirect href="/" />;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!sunday) {
    return (
      <NightPage bubble={bubble} title={problem ? 'That didn’t load' : sunday === null ? 'No results yet' : ''} line={problem ?? (sunday === null ? 'The first ones come on Sunday.' : undefined)} onClose={close} foot={problem ? <CoverButton label="Try again" onPress={load} /> : null}>
        {!problem && sunday === undefined ? <ActivityIndicator color="#ffffff" /> : null}
      </NightPage>
    );
  }

  const [lead, ...rest] = movesFor(sunday.titles, userId);
  const last = sunday.number === 8 && sunday.marks.some(Boolean);
  return (
    <NightPage
      bubble={bubble}
      eyebrow={`${bubble.name}, Sunday’s results`}
      title={sundayHeadline(sunday, userId)}
      line={lead ? becauseLine(lead, userId) : undefined}
      onClose={close}
      foot={
        last ? (
          <CoverButton label={`Look back at ${seasonName(sunday.season).toLowerCase()}`} onPress={() => router.replace({ pathname: '/season/[bubbleId]', params: { bubbleId, number: String(sunday.season) } })} />
        ) : (
          <CoverButton label="See all titles" quiet onPress={() => router.replace({ pathname: '/titles/[bubbleId]', params: { bubbleId } })} />
        )
      }>
      {rest.length > 0 ? (
        <View style={styles.rows}>
          {byHolder(rest).map(({ person, names, from }) => (
            <NightRow key={person.userId} person={person} line={`${person.userId === userId ? 'You’re' : `${person.displayName} is`} ${names}`} note={from.join(' ')} />
          ))}
        </View>
      ) : null}
      <View style={styles.week}>
        <Text style={styles.together}>{togetherLine(sunday.gatherings)}</Text>
        <SeasonMarks bubble={bubble} marks={sunday.marks} night size={34} />
        <Text style={styles.small}>
          {seasonName(sunday.season)}, week {sunday.number} of 8
        </Text>
      </View>
    </NightPage>
  );
}

const styles = StyleSheet.create({
  rows: { gap: 10 },
  week: { borderTopColor: 'rgba(255,255,255,0.25)', borderTopWidth: StyleSheet.hairlineWidth, gap: 12, paddingTop: 18 },
  together: { color: '#ffffff', fontSize: 17, fontWeight: '600' },
  small: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
});
