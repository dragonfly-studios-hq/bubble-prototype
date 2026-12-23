import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { splitBubbles } from '@/bubbles/rules';
import { useHome } from '@/home/useHome';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Glass } from '@/ui/Glass';

export default function Bubbles() {
  const router = useRouter();
  const { account, refresh: refreshAccount } = useAccount();
  const { home, refresh, setPins } = useHome();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useLive(['members', 'invitations'], () => void refreshAccount());
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  if (!account) return null;
  const { pinned, others } = splitBubbles(account.bubbles, home?.pins.map((pin) => pin.id) ?? []);

  async function togglePin(id: string, pin: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      setPins(await api.setPin(id, pin));
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      if (failure.code === 'version_conflict' || failure.code === 'not_found') await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccount(), refresh()]);
    } finally {
      setRefreshing(false);
    }
  }

  const row = (bubble: (typeof account.bubbles)[number], isPinned: boolean) => (
    <Glass key={bubble.id} style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={bubble.name}
        onPress={() => router.push({ pathname: '/feed/[id]', params: { id: bubble.id } })}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Text style={styles.name}>{bubble.name}</Text>
        <Text style={styles.meta}>
          {bubble.members.length} {bubble.members.length === 1 ? 'member' : 'members'}
          {bubble.role === 'admin' ? ' · Host' : ''}
        </Text>
      </Pressable>
      {home ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPinned ? `Unpin ${bubble.name}` : `Pin ${bubble.name}`}
          accessibilityState={{ disabled: busy, selected: isPinned }}
          disabled={busy}
          hitSlop={8}
          onPress={() => void togglePin(bubble.id, !isPinned)}
          style={[styles.pin, busy && styles.pressed]}>
          <Text style={[styles.pinGlyph, isPinned && styles.pinOn]}>{isPinned ? '★' : '☆'}</Text>
        </Pressable>
      ) : null}
    </Glass>
  );

  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
          <Text accessibilityRole="header" style={styles.title}>
            Bubbles
          </Text>
          {pinned.length > 0 ? (
            <View style={styles.group}>
              <Text accessibilityRole="header" style={styles.heading}>
                Pinned
              </Text>
              {pinned.map((bubble) => row(bubble, true))}
            </View>
          ) : null}
          <View style={styles.group}>
            {pinned.length > 0 ? (
              <Text accessibilityRole="header" style={styles.heading}>
                All bubbles
              </Text>
            ) : null}
            {account.bubbles.length === 0 ? <Text style={styles.meta}>You’re not in any bubbles yet.</Text> : null}
            {others.map((bubble) => row(bubble, false))}
          </View>
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
          <Button
            label="Create a bubble"
            variant={account.bubbles.length === 0 ? 'primary' : 'quiet'}
            onPress={() => router.push('/create-bubble')}
          />
        </ScrollView>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 20, padding: 24 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  group: { gap: 10 },
  heading: { color: colors.quiet, fontSize: 14, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  row: { alignItems: 'center', flexDirection: 'row' },
  main: { flex: 1, gap: 2, padding: 16 },
  pressed: { opacity: 0.7 },
  name: { color: colors.ink, fontSize: 19, fontWeight: '600' },
  meta: { color: colors.quiet, fontSize: 15 },
  pin: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 52 },
  pinGlyph: { color: colors.quiet, fontSize: 24 },
  pinOn: { color: colors.brand },
  error: { color: colors.danger, fontSize: 15 },
});
