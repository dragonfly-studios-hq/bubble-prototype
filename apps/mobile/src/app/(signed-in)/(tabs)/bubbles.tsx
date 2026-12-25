import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { latestOf, newsCount, sectionBubbles, shortAge } from '@/bubbles/rules';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { useHome } from '@/home/useHome';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Backdrop } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { ScreenTitle } from '@/ui/ScreenTitle';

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
    const unread = newsCount(entry);
    const latest = latestOf(entry);
    return (
      <View key={bubble.id} style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unread > 0 ? `${bubble.name}, ${unread} new` : bubble.name}
          onPress={() => router.push({ pathname: '/feed/[id]', params: { id: bubble.id } })}
          style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
          <SoapBubble bubble={bubble} size={50} />
          <View style={styles.words}>
          <View style={styles.line}>
            <Text numberOfLines={1} style={[styles.name, unread > 0 && styles.nameUnread]}>
              {bubble.name}
            </Text>
            {latest ? <Text style={styles.age}>{shortAge(latest.at)}</Text> : null}
          </View>
          <View style={styles.line}>
            <Text numberOfLines={1} style={styles.activity}>
              {latest?.line ?? 'Nothing yet'}
            </Text>
            {unread > 0 ? (
              <Text style={styles.newsText}>{unread} new</Text>
            ) : null}
          </View>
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
            <Icon name={isPinned ? 'pin.fill' : 'pin'} size={18} color={isPinned ? colors.ink : colors.quiet} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  const section = (title: string, bubbles: typeof account.bubbles, isPinned: boolean) =>
    bubbles.length === 0 ? null : (
      <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.heading}>
          {title}
        </Text>
        <View>
          {bubbles.map((bubble, index) => (
            <View key={bubble.id}>
              {index > 0 ? <Divider /> : null}
              {row(bubble, isPinned)}
            </View>
          ))}
        </View>
      </View>
    );

  return (
    <Backdrop>
      <SafeAreaView edges={['top']} style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
          <ScreenTitle
            title="Bubbles"
            action={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create a bubble"
                hitSlop={8}
                onPress={() => router.push('/create-bubble')}
                style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
                <Icon name="plus" size={22} color={colors.ink} />
              </Pressable>
            }
          />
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
  body: { gap: 28, paddingHorizontal: 24, paddingVertical: 16 },
  add: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 44 },
  group: { gap: 6 },
  heading: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  row: { alignItems: 'center', flexDirection: 'row' },
  main: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 14, paddingVertical: 12 },
  words: { flex: 1, gap: 4 },
  pressed: { opacity: 0.7 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  name: { color: colors.ink, flexShrink: 1, fontSize: 18, fontWeight: '500' },
  nameUnread: { fontWeight: '700' },
  age: { color: colors.quiet, fontSize: 13 },
  activity: { color: colors.quiet, flex: 1, fontSize: 15 },
  newsText: { color: colors.brand, fontSize: 13, fontWeight: '600' },
  pin: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 40 },
  error: { color: colors.danger, fontSize: 15 },
});
