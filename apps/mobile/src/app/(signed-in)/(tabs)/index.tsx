import { toBubbleError } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { hasUnusableLink } from '@/account/invitations';
import { activityLine, sectionBubbles, shortAge } from '@/bubbles/rules';
import { IntroCard } from '@/bubbles/IntroCard';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { useHome } from '@/home/useHome';
import { useIntroductions } from '@/introductions/useIntroductions';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { unreadNotificationsLabel } from '@/notifications/rules';
import { useUnreadNotifications } from '@/notifications/useNotifications';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Backdrop } from '@/ui/Glass';
import { Icon } from '@/ui/Icon';
import { Wordmark } from '@/ui/Wordmark';

/** The landing page: a line for the day, the two ways into a bubble, and your bubbles. */
export default function Bubbles() {
  const router = useRouter();
  const { account, linkToken, dismissLink, refresh: refreshAccount } = useAccount();
  const alerts = useUnreadNotifications();
  const intros = useIntroductions();
  const { home, refresh, setPins } = useHome();
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useLive(['members', 'invitations'], () => void refreshAccount());
  useLive(['notifications'], () => void alerts.refresh());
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
      await Promise.all([refreshAccount(), refresh(), refreshActivity(), alerts.refresh(), intros.refresh()]);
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
            <Icon name={isPinned ? 'pin.fill' : 'pin'} size={18} color={isPinned ? colors.ink : '#c4bacb'} />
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
          <View style={styles.header}>
            <Wordmark />
            <View style={styles.tools}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Events"
                hitSlop={8}
                onPress={() => router.push('/plans')}
                style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
                <Icon name="calendar" size={24} color={colors.ink} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={alerts.count > 0 ? `Notifications, ${unreadNotificationsLabel(alerts.count)}` : 'Notifications'}
                hitSlop={8}
                onPress={() => router.push('/notifications')}
                style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
                <Icon name="bell" size={24} color={colors.ink} />
                {alerts.count > 0 ? <View accessible={false} style={styles.bellDot} /> : null}
              </Pressable>
            </View>
          </View>
          {hasUnusableLink(account, linkToken) ? (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>
                That invitation link can’t be used. It may have expired, already been used, or been sent to a different
                email address. Ask the person who invited you for a new one.
              </Text>
              <Button label="Dismiss" variant="quiet" onPress={dismissLink} />
            </View>
          ) : null}
          <IntroCard
            name={account.displayName ?? ''}
            pendingInvites={account.invitations.length + intros.introductions.length}
            onCreate={() => router.push('/create-bubble')}
            onJoin={() => router.push('/join')}
          />
          {section('Pinned', pinned, true)}
          {section('Unread', unread, false)}
          {section('All bubbles', rest, false)}
          {account.bubbles.length === 0 ? <Text style={styles.activity}>You’re not in any bubbles yet. Create one or join with an invite.</Text> : null}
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
  body: { gap: 28, paddingBottom: 120, paddingHorizontal: 20, paddingTop: 4 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 52 },
  tools: { alignItems: 'center', flexDirection: 'row' },
  tool: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  bellDot: { backgroundColor: colors.brand, borderColor: '#fff', borderRadius: 6, borderWidth: 2, height: 12, position: 'absolute', right: 8, top: 8, width: 12 },
  notice: { backgroundColor: '#fdf0ee', borderRadius: 16, gap: 4, padding: 16 },
  noticeText: { color: '#7a2b24', fontSize: 15, lineHeight: 21 },
  group: { gap: 6 },
  heading: { color: colors.quiet, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  row: { alignItems: 'center', flexDirection: 'row' },
  main: { flex: 1, gap: 4, paddingVertical: 16 },
  pressed: { opacity: 0.7 },
  line: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  name: { color: colors.ink, flexShrink: 1, fontSize: 18, fontWeight: '500' },
  nameUnread: { fontWeight: '700' },
  age: { color: colors.quiet, fontSize: 13 },
  activity: { color: colors.quiet, flex: 1, fontSize: 15 },
  news: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  dot: { backgroundColor: colors.brand, borderRadius: 4, height: 8, width: 8 },
  newsText: { color: colors.brand, fontSize: 13, fontWeight: '600' },
  pin: { alignItems: 'center', justifyContent: 'center', minHeight: 44, minWidth: 40 },
  error: { color: colors.danger, fontSize: 15 },
});
