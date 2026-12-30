import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { IssuedCard, ReferralReview, type Issued } from '@/bubbles/InvitePanels';
import { LeavePanel } from '@/bubbles/LeavePanel';
import { InfoRow } from '@/bubbles/InfoRow';
import { PeopleStrip } from '@/bubbles/PeopleStrip';
import type { BubbleTab } from '@/bubbles/rules';
import { useBubbleAct } from '@/bubbles/useBubbleAct';
import { api } from '@/lib/supabase';
import { AnyBubble } from '@/looks/AnyBubble';
import { Drift } from '@/looks/Drift';
import { backdropOf, nameFont, themeOf } from '@/looks/looks';
import { MutePanel } from '@/safety/MutePanel';
import { ReportsPanel } from '@/safety/ReportsPanel';
import { colors } from '@/theme';
import { titlesByPerson } from '@/titles/rules';
import { useTitles } from '@/titles/useTitles';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Backdrop } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { Section } from '@/ui/Section';

/** Everything about a bubble besides its chat: who is in it, and the way to its List, plans and Lore. */
export default function BubbleInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const userId = useAuth().session?.user.id;
  const { act, busy, problem } = useBubbleAct();
  const [issued, setIssued] = useState<Issued | null>(null);
  const { page: titles, refresh: refreshTitles } = useTitles(id);
  useFocusEffect(useCallback(() => void refreshTitles(), [refreshTitles]));

  const bubble = account?.bubbles.find((b) => b.id === id);
  // Leaving, closing or being removed makes the bubble disappear from the account.
  if (!bubble || !userId) return <Redirect href="/" />;

  const isAdmin = bubble.role === 'admin';
  const own = !bubble.merge;
  const waiting = isAdmin && own && bubble.referrals.length > 0;

  const go = (tab: BubbleTab) => router.push({ pathname: '/feed/[id]', params: { id, tab } });

  return (
    <Backdrop moving={backdropOf(bubble.id, bubble.look)} theme={themeOf(bubble.id, bubble.look)}>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24, paddingTop: insets.top + 8 }]} keyboardShouldPersistTaps="handled" refreshControl={<AccountRefresh />}>
        <View style={styles.top}>
          <Drift turn={0}>
            <AnyBubble bubble={bubble} size={104} />
          </Drift>
          <Text accessibilityRole="header" style={[styles.name, nameFont(bubble.look.nameStyle, 34)]}>
            {bubble.name}
          </Text>
          {bubble.description ? <Text style={styles.description}>{bubble.description}</Text> : null}
          {isAdmin && own ? (
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push({ pathname: '/edit-bubble/[id]', params: { id } })} style={({ pressed }) => [styles.look, pressed && styles.pressed]}>
                <Icon name="pencil" size={15} color={colors.ink} />
                <Text style={styles.lookText}>Edit bubble</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push({ pathname: '/customise/[id]', params: { id } })} style={({ pressed }) => [styles.look, pressed && styles.pressed]}>
                <Icon name="paintbrush" size={15} color={colors.ink} />
                <Text style={styles.lookText}>Make it yours</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
        {issued ? <IssuedCard bubbleName={bubble.name} issued={issued} onDone={() => setIssued(null)} /> : null}

        <Section title="People">
          <PeopleStrip
            bubble={bubble}
            userId={userId}
            busy={busy}
            titles={titles && own ? titlesByPerson(titles.titles) : undefined}
            onSetRole={(member, role) => void act(() => api.setMemberRole(bubble.id, member.userId, role))}
            onRemove={(member) => void act(() => api.removeMember(bubble.id, member.userId))}
            onOpen={(member) => router.push({ pathname: '/person/[userId]', params: { userId: member.userId } })}
            onMessage={(member) => router.push({ pathname: '/messages/[userId]', params: { userId: member.userId } })}
            onBring={own ? () => router.push({ pathname: '/bring/[bubbleId]', params: { bubbleId: id } }) : undefined}
          />
        </Section>

        {own ? (
          <View>
            <InfoRow icon="list.number" label="The List" onPress={() => go('list')} />
            <InfoRow icon="calendar" label="Plans" onPress={() => go('plans')} />
            <InfoRow icon="photo.on.rectangle" label="Lore" onPress={() => go('lore')} />
            <InfoRow icon="rosette" label="Titles" onPress={() => router.push({ pathname: '/titles/[bubbleId]', params: { bubbleId: id } })} />
            <InfoRow icon="questionmark.bubble" label="Daily question" onPress={() => router.push({ pathname: '/question/[bubbleId]', params: { bubbleId: id } })} />
          </View>
        ) : (
          <InfoRow icon="calendar" label="Plans" onPress={() => go('plans')} />
        )}

        {waiting ? (
          <Section title="Asking to join">
            <ReferralReview bubble={bubble} busy={busy} act={act} onIssued={setIssued} />
          </Section>
        ) : null}
        {isAdmin ? <ReportsPanel bubbleId={bubble.id} /> : null}

        <View>
          <MutePanel bubbleId={bubble.id} />
          <LeavePanel bubble={bubble} userId={userId} busy={busy} act={act} />
        </View>
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={({ pressed }) => [styles.back, { top: insets.top + 6 }, pressed && styles.pressed]}>
        <Icon name="chevron.left" size={20} color={colors.ink} />
      </Pressable>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  body: { gap: 30, paddingHorizontal: 20 },
  top: { alignItems: 'center', gap: 6 },
  name: { color: colors.ink, textAlign: 'center' },
  description: { color: colors.quiet, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  look: { alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 36 },
  actions: { flexDirection: 'row', gap: 22 },
  lookText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', left: 4, position: 'absolute', width: 44 },
  pressed: { opacity: 0.6 },
  error: { color: colors.danger, fontSize: 15 },
});
