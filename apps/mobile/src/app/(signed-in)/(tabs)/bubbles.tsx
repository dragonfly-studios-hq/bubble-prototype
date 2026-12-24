import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { activityLine, sectionBubbles, shortAge } from '@/bubbles/rules';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { useHome } from '@/home/useHome';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Backdrop, Glass } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';

export default function Bubbles() {
  const router = useRouter();
  const { account, refresh: refreshAccount } = useAccount();
  const { home, refresh, setPins } = useHome();
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useLive(['members', 'invitations'], () => void refreshAccount());
  useFocusEffect(
    useCallback(() => {
      void refresh();
      void refreshActivity();
    }, [refresh, refreshActivity]),
  );

  if (!account) return null;
  const { pinned, unread, rest } = sectionBubbles(account.bubbles, home?.pins.map((pin) => pin.id) ?? [], activity);
  const showHeadings = [pinned, unread, rest].filter((list) => list.length > 0).length > 1;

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
      await Promise.all([refreshAccount(), refresh(), refreshActivity()]);
    } finally {
      setRefreshing(false);
    }
  }

  const row = (bubble: (typeof account.bubbles)[number], isPinned: boolean) => {
    const entry = activity.get(bubble.id);
    const unread = entry?.unread ?? 0;
    return (
      <View key={bubble.id} style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `${bubble.name}, ${unread} new` : bubble.name}
          onPress={() => router.push({ pathname: '/feed/[id]', params: { id: bubble.id } })}
          style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
          <View style={styles.line}>
            <Text numberOfLines={1} style={[styles.name, unread > 0 && styles.nameUnread]}>
              {bubble.name}
            </Text>
            {entry?.last ? <Text style={styles.age}>{shortAge(entry.last.at)}</Text> : null}
          </View>
          <View style={styles.line}>
            <Text numberOfLines={1} style={styles.activity}>
              {activityLine(entry?.last ?? null)}
            </Text>
            {unread > 0 ? (
              <View style={styles.news}>
                <View style={styles.dot} />
                <Text style={styles.newsText}>{unread} new</Text>
              </View>
            ) : null}
          </View>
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
            <Icon name={isPinned ? 'pin.fill' : 'pin'} size={18} color={isPinned ? colors.brand : '#b9aec2'} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  const section = (title: string, bubbles: typeof account.bubbles, isPinned: boolean) =>
    bubbles.length === 0 ? null : (
      <View style={styles.group}>
        {showHeadings ? (
          <Text accessibilityRole="header" style={styles.heading}>
            {title}
          </Text>
        ) : null}
        <Glass style={styles.list}>
          {bubbles.map((bubble, index) => (
            <View key={bubble.id} style={index > 0 && styles.divided}>
              {row(bubble, isPinned)}
            </View>
          ))}
        </Glass>
      </View>
    );

  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
          <View style={styles.titleRow}>
            <Text accessibilityRole="header" style={styles.title}>
              Bubbles
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create a bubble"
              hitSlop={8}
              onPress={() => router.push('/create-bubble')}
              style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
              <Icon name="plus" size={22} color={colors.brand} />
            </Pressable>
          </View>
          {section('Pinned', pinned, true)}
          {section('Unread', unread, false)}
          {section('All bubbles', rest, false)}
          {account.bubbles.length === 0 ? (
            <View style={styles.group}>
              <Text style={styles.activity}>You’re not in any bubbles yet.</Text>
              <Button label="Create a bubble" onPress={() => router.push('/create-bubble')} />
            </View>
          ) : null}
          {problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {problem}
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { gap: 24, padding: 24 },
  titleRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  add: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
  group: { gap: 10 },
  heading: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  list: { overflow: 'hidden' },
  divided: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
  row: { alignItems: 'center', flexDirection: 'row' },
  main: { flex: 1, gap: 3, paddingBottom: 14, paddingLeft: 16, paddingTop: 14 },
  pressed: { opacity: 0.7 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  name: { color: colors.ink, flexShrink: 1, fontSize: 18, fontWeight: '500' },
  nameUnread: { fontWeight: '700' },
  age: { color: colors.quiet, fontSize: 13 },
  activity: { color: colors.quiet, flex: 1, fontSize: 15 },
  news: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  dot: { backgroundColor: colors.brand, borderRadius: 4, height: 8, width: 8 },
  newsText: { color: colors.brand, fontSize: 13, fontWeight: '600' },
  pin: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 48 },
  error: { color: colors.danger, fontSize: 15 },
});
