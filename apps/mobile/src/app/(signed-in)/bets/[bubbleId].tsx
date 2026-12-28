import { toBubbleError, type Bet, type BetList, type ChatMessage } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { BetCard } from '@/bets/BetCard';
import { api } from '@/lib/supabase';
import { useLive } from '@/live/LiveProvider';
import { themeOf } from '@/looks/looks';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

/** Every bet in a bubble that's still going, and how the last ones ended. */
export default function Bets() {
  const { bubbleId } = useLocalSearchParams<{ bubbleId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const { session } = useAuth();
  const [bets, setBets] = useState<BetList | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setBets(await api.listBets(bubbleId));
      setProblem(null);
    } catch (error) {
      setProblem(toBubbleError(error).message);
    }
  }, [bubbleId]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useLive(['chat'], refresh, bubbleId);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  const userId = session?.user.id;
  if (!bubble || !userId) return <Redirect href="/" />;
  const theme = themeOf(bubble.id, bubble.look);

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }
  // Settling one moves it from the first list to the second.
  const changed = (message: ChatMessage) => {
    const swap = (list: ChatMessage[]) => list.map((m) => (m.id === message.id ? message : m));
    setBets((current) => current && { open: swap(current.open), settled: swap(current.settled) });
    void refresh();
  };
  const section = (title: string, list: ChatMessage[]) =>
    list.length > 0 ? (
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {list.flatMap((message) => (message.bet ? [<BetCard key={message.id} message={message as ChatMessage & { bet: Bet }} onChange={changed} onStale={() => void refresh()} theme={theme} userId={userId} />] : []))}
      </View>
    ) : null;

  const call = <Button label="Call something" variant="soft" onPress={() => router.push({ pathname: '/call-it/[bubbleId]', params: { bubbleId } })} />;
  return (
    <ScrollView
      contentContainerStyle={styles.body}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      style={styles.screen}>
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      {bets ? (
        <>
          {bets.open.length + bets.settled.length === 0 ? <Text style={styles.empty}>Nobody has called anything yet. Somebody’s always late, so start there.</Text> : null}
          {section('Still going', bets.open)}
          {section('Settled', bets.settled)}
          {call}
        </>
      ) : problem ? (
        <Button label="Try again" onPress={() => void refresh()} />
      ) : (
        <ActivityIndicator color={colors.brand} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 26, padding: 16, paddingBottom: 48 },
  section: { gap: 12 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  empty: { color: colors.quiet, fontSize: 17, lineHeight: 24 },
  error: { color: colors.danger, fontSize: 15 },
});
