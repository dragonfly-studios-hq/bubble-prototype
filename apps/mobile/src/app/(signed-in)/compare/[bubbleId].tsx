import { toBubbleError, type ListCategory, type ListItem, type ListPair } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { api } from '@/lib/supabase';
import { categoryLabel, isCategory } from '@/list/rules';
import { Cover, Grain } from '@/looks/Cover';
import { nameFont, PLAIN_LOOK } from '@/looks/looks';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';

/** Enough answers to place a new thing well without it feeling like a survey. */
const ROUNDS = 4;

/** The next pair, or once a new thing has been compared enough, where it ended up. */
async function findNext(bubbleId: string, category: ListCategory, item: string | null, skip: string[], done: number) {
  const pair = item && done >= ROUNDS ? null : await api.nextListPair(bubbleId, category, { itemId: item, skip });
  const placed = !pair && item ? ((await api.getList(bubbleId)).find((entry) => entry.id === item) ?? null) : null;
  return { pair, placed };
}

/** Two things from the List: tap the one you'd choose. With an itemId, one side stays put until it has found its place. */
export default function Compare() {
  const { bubbleId, category, itemId } = useLocalSearchParams<{ bubbleId: string; category: string; itemId?: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const [pair, setPair] = useState<ListPair | null>(null);
  const [placed, setPlaced] = useState<ListItem | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'done'>('loading');
  const [problem, setProblem] = useState<string | null>(null);
  const [focus, setFocus] = useState(itemId ?? null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [rounds, setRounds] = useState(0);

  const next = useCallback(
    (item: string | null, skip: string[], done: number) =>
      findNext(bubbleId, category as ListCategory, item, skip, done).then(
        (found) => {
          setPair(found.pair);
          setPlaced(found.placed);
          setStatus(found.pair ? 'ready' : 'done');
        },
        (error) => {
          setProblem(toBubbleError(error).message);
          setStatus('ready');
        },
      ),
    [bubbleId, category],
  );
  useEffect(() => {
    void next(itemId ?? null, [], 0);
  }, [next, itemId]);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble || !isCategory(category)) return <Redirect href="/" />;

  function load(item: string | null, skip: string[], done: number) {
    setStatus('loading');
    setProblem(null);
    void next(item, skip, done);
  }

  async function pick(winner: ListItem, loser: ListItem) {
    setStatus('loading');
    setProblem(null);
    try {
      await api.pickListItem(winner.id, loser.id);
    } catch (error) {
      setProblem(toBubbleError(error).message);
      setStatus('ready');
      return;
    }
    setRounds(rounds + 1);
    await next(focus, skipped, rounds + 1);
  }

  function skip() {
    if (!pair) return;
    const all = [...skipped, pair.b.id, ...(focus ? [] : [pair.a.id])];
    setSkipped(all);
    load(focus, all, rounds);
  }

  function keepGoing() {
    setFocus(null);
    setPlaced(null);
    setSkipped([]);
    load(null, [], rounds);
  }

  if (status === 'done') {
    const landed = placed && placed.rank !== null;
    return (
      <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
        <View style={[styles.card, styles.landing]}>
          <Cover bubble={bubble} />
          <LinearGradient colors={['rgba(14,11,17,0.2)', 'rgba(14,11,17,0.86)']} style={StyleSheet.absoluteFill} />
          <Grain />
          {landed ? <Text style={[styles.place, nameFont(bubble.look.nameStyle, 88)]}>No. {placed.rank}</Text> : null}
          <Text adjustsFontSizeToFit numberOfLines={3} style={[styles.name, nameFont(bubble.look.nameStyle, 32)]}>
            {landed ? placed.title : 'That’s all for now'}
          </Text>
          <Text style={styles.copy}>
            {landed
              ? `That’s where it stands in ${categoryLabel(category)} so far. It moves as your friends pick too.`
              : `${placed ? `${placed.title} is on the List.` : `You’ve been through ${categoryLabel(category)}.`} Add more and there’s more to argue about.`}
          </Text>
        </View>
        <View>
          <Button label="Done" onPress={() => router.back()} />
          {placed ? <Button label="Compare others" variant="quiet" onPress={keepGoing} /> : null}
        </View>
      </SafeAreaView>
    );
  }

  const busy = status === 'loading';
  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.ask}>
          Which would you choose?
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={6} onPress={() => router.back()} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Icon name="xmark" size={16} color={colors.ink} />
        </Pressable>
      </View>
      {pair ? (
        [pair.a, pair.b].map((item, side) => (
          <Pressable
            key={side}
            accessibilityRole="button"
            accessibilityLabel={`Choose ${item.title}`}
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void pick(item, side === 0 ? pair.b : pair.a)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <Cover bubble={side === 0 ? bubble : { id: bubble.id, look: { ...PLAIN_LOOK, theme: bubble.look.theme } }} />
            <LinearGradient colors={['rgba(14,11,17,0.28)', 'rgba(14,11,17,0.78)']} style={StyleSheet.absoluteFill} />
            <Grain />
            <Text adjustsFontSizeToFit numberOfLines={3} style={[styles.name, nameFont(bubble.look.nameStyle, 32)]}>
              {item.title}
            </Text>
          </Pressable>
        ))
      ) : busy ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      {pair ? <Button label="I can’t say" variant="quiet" disabled={busy} onPress={skip} /> : problem ? <Button label="Try again" onPress={() => load(focus, skipped, rounds)} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1, gap: 12, padding: 16 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 4 },
  ask: { color: colors.ink, flex: 1, fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  close: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  card: { backgroundColor: colors.night, borderRadius: 28, flex: 1, justifyContent: 'flex-end', overflow: 'hidden', padding: 22 },
  name: { color: colors.onNight },
  landing: { gap: 6 },
  place: { color: colors.onNight },
  copy: { color: 'rgba(255,255,255,0.88)', fontSize: 16, lineHeight: 23 },
  error: { color: colors.danger, fontSize: 15, textAlign: 'center' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.985 }] },
});
