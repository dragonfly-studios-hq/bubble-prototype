import { toBubbleError, type PinnedBubble } from '@bubble/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { InvitationCard } from '@/account/InvitationCard';
import { hasUnusableLink, orderInvitations } from '@/account/invitations';
import { useAuth } from '@/auth/AuthProvider';
import { EventCard } from '@/events/EventCard';
import { ActionRow } from '@/home/ActionRow';
import { PinnedBubbles } from '@/home/PinnedBubbles';
import { actionsHidden, describeAction, inViewerZone, threadHref, threadKey } from '@/home/rules';
import { ThreadRow } from '@/home/ThreadRow';
import { useHome } from '@/home/useHome';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { unreadLabel } from '@/messages/rules';
import { unreadNotificationsLabel } from '@/notifications/rules';
import { useUnreadNotifications } from '@/notifications/useNotifications';
import { UnreadBadge } from '@/messages/UnreadBadge';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';

export default function Home() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { account, linkToken, problem, dismissLink, refresh: refreshAccount } = useAccount();
  const { status, home, problem: homeProblem, refresh, setPins } = useHome();
  const [reordering, setReordering] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinProblem, setPinProblem] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const alerts = useUnreadNotifications();

  // Live changes refetch quietly; an account refresh is only needed when bubbles or invitations changed.
  useLive(['feed', 'events', 'members', 'invitations', 'dm', 'notifications'], () => void refresh());
  useLive(['members', 'invitations'], () => void refreshAccount());

  // Reload when the screen comes back into view and whenever the account changes (an invitation was answered).
  useFocusEffect(
    useCallback(() => {
      if (account) void refresh();
    }, [refresh, account]),
  );

  if (!account) return null;
  const pinnedIds = new Set(home?.pins.map((pin) => pin.id));

  async function changePins(run: () => Promise<PinnedBubble[]>) {
    setPinBusy(true);
    setPinProblem(null);
    try {
      setPins(await run());
    } catch (error) {
      const failure = toBubbleError(error);
      setPinProblem(failure.message);
      if (failure.code === 'version_conflict' || failure.code === 'not_found') await refresh();
    } finally {
      setPinBusy(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccount(), refresh(), alerts.refresh()]);
    } finally {
      setRefreshing(false);
    }
  }

  const openBubble = (id: string) => router.push({ pathname: '/feed/[id]', params: { id } });
  const hidden = home ? actionsHidden(home.actionCount, home.actions.length) : 0;
  const shownProblem = pinProblem ?? problem ?? (status === 'error' ? homeProblem : null);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
        <Text style={styles.eyebrow}>Signed in as {account.email}</Text>
        <Text accessibilityRole="header" style={styles.title}>
          Hi, {account.displayName}
        </Text>

        {hasUnusableLink(account, linkToken) ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              That invitation link can’t be used with this account. It may be for a different email address, have
              expired, or already been used. Ask the person who invited you for a new one.
            </Text>
            <Button label="Dismiss" variant="quiet" onPress={dismissLink} />
          </View>
        ) : null}

        {home ? (
          home.actions.length > 0 ? (
            <Section title="Needs you">
              {home.actions.map((action) => {
                if (action.kind === 'invitation') {
                  const known = account.invitations.find((invitation) => invitation.id === action.id);
                  return (
                    <InvitationCard
                      key={`invitation-${action.id}`}
                      invitation={
                        known ?? {
                          id: action.id,
                          bubbleName: action.bubbleName,
                          invitedBy: action.invitedBy,
                          expiresAt: action.expiresAt,
                          fromLink: action.fromLink,
                        }
                      }
                    />
                  );
                }
                const line = describeAction(action);
                return <ActionRow key={`${action.kind}-${action.id}`} line={line} onPress={() => line.href && router.push(line.href)} />;
              })}
              {hidden > 0 ? <Text style={styles.copy}>{hidden} more waiting for you.</Text> : null}
            </Section>
          ) : null
        ) : (
          orderInvitations(account.invitations).map((invitation) => <InvitationCard key={invitation.id} invitation={invitation} />)
        )}

        {home && home.pins.length > 0 ? (
          <Section title="Pinned">
            <PinnedBubbles
              pins={home.pins}
              reordering={reordering}
              busy={pinBusy}
              onOpen={openBubble}
              onMove={(next) => void changePins(() => api.reorderPins(next.map((pin) => pin.id)))}
              onUnpin={(id) => void changePins(() => api.setPin(id, false))}
              onToggleReorder={() => setReordering((on) => !on)}
            />
          </Section>
        ) : null}

        {home ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={alerts.count > 0 ? `Notifications, ${unreadNotificationsLabel(alerts.count)}` : 'Notifications'}
            onPress={() => router.push('/notifications')}
            style={({ pressed }) => [styles.messages, pressed && styles.pressed]}>
            <Text style={styles.messagesLabel}>Notifications</Text>
            <UnreadBadge count={alerts.count} label={unreadNotificationsLabel(alerts.count)} />
          </Pressable>
        ) : null}

        {home ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={home.unreadMessages > 0 ? `Messages, ${unreadLabel(home.unreadMessages)}` : 'Messages'}
            onPress={() => router.push('/messages')}
            style={({ pressed }) => [styles.messages, pressed && styles.pressed]}>
            <Text style={styles.messagesLabel}>Messages</Text>
            <UnreadBadge count={home.unreadMessages} />
          </Pressable>
        ) : null}

        {home && home.recent.length > 0 ? (
          <Section title="Recent conversations">
            {home.recent.map((thread) => (
              <ThreadRow key={threadKey(thread)} thread={thread} onPress={() => router.push(threadHref(thread))} />
            ))}
          </Section>
        ) : null}

        {home && home.events.length > 0 ? (
          <Section title="Coming up">
            {home.events.map((event) => (
              <EventCard
                key={event.id}
                event={inViewerZone(event)}
                onPress={() => router.push({ pathname: '/event/[eventId]', params: { eventId: event.id } })}
              />
            ))}
          </Section>
        ) : null}

        <Section title="Your bubbles">
          {account.bubbles.length === 0 ? <Text style={styles.copy}>You’re not in any bubbles yet.</Text> : null}
          {account.bubbles.map((bubble) => {
            const pinned = pinnedIds.has(bubble.id);
            return (
              <View key={bubble.id} style={styles.bubbleRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={bubble.name}
                  onPress={() => openBubble(bubble.id)}
                  style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}>
                  <Text style={styles.bubbleName}>{bubble.name}</Text>
                  <Text style={styles.bubbleMeta}>
                    {bubble.members.length} {bubble.members.length === 1 ? 'member' : 'members'}
                    {bubble.role === 'admin' ? ' · Admin' : ''}
                  </Text>
                </Pressable>
                {home ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={pinned ? `Unpin ${bubble.name}` : `Pin ${bubble.name}`}
                    accessibilityState={{ disabled: pinBusy, selected: pinned }}
                    disabled={pinBusy}
                    onPress={() => void changePins(() => api.setPin(bubble.id, !pinned))}
                    style={[styles.pin, pinned && styles.pinOn, pinBusy && styles.pressed]}>
                    <Text style={[styles.pinText, pinned && styles.pinTextOn]}>{pinned ? 'Pinned' : 'Pin'}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          <Button label="Create a bubble" variant={account.bubbles.length === 0 ? 'primary' : 'quiet'} onPress={() => router.push('/create-bubble')} />
        </Section>

        {shownProblem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {shownProblem}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Account" variant="quiet" onPress={() => router.push('/account')} />
        <Button label="Sign out" variant="quiet" onPress={() => signOut()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { gap: 24, paddingHorizontal: 24, paddingVertical: 24 },
  footer: { paddingHorizontal: 28, paddingBottom: 12 },
  eyebrow: { color: colors.brand, fontSize: 13, fontWeight: '700', letterSpacing: 0.5 },
  title: { color: colors.ink, fontSize: 40, fontWeight: '700', marginTop: -16 },
  copy: { color: colors.quiet, fontSize: 16 },
  bubbleRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  bubble: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, flex: 1, gap: 2, padding: 16 },
  pressed: { opacity: 0.7 },
  bubbleName: { color: colors.ink, fontSize: 19, fontWeight: '600' },
  bubbleMeta: { color: colors.quiet, fontSize: 15 },
  pin: { alignItems: 'center', borderColor: colors.edge, borderRadius: 12, borderWidth: 1, justifyContent: 'center', minHeight: 44, minWidth: 64, paddingHorizontal: 10 },
  pinOn: { backgroundColor: colors.wash, borderColor: colors.brand },
  pinText: { color: colors.quiet, fontSize: 14, fontWeight: '700' },
  pinTextOn: { color: colors.brand },
  messages: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'space-between', padding: 16 },
  messagesLabel: { color: colors.ink, fontSize: 19, fontWeight: '600' },
  notice: { backgroundColor: '#fdf0ee', borderRadius: 16, gap: 4, padding: 16 },
  noticeText: { color: '#7a2b24', fontSize: 15, lineHeight: 21 },
  error: { color: '#b3261e', fontSize: 15 },
});
