import type { AlbumCard, EventSummary } from '@bubble/shared';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { NightStrip } from '@/albums/NightStrip';
import { useAuth } from '@/auth/AuthProvider';
import { hostNotes, type HostNote } from '@/bubbles/host';
import { HostNotes } from '@/bubbles/HostNotes';
import { IssuedCard, ReferralReview, type Issued } from '@/bubbles/InvitePanels';
import { LeavePanel } from '@/bubbles/LeavePanel';
import { PeopleStrip } from '@/bubbles/PeopleStrip';
import { useBubbleAct } from '@/bubbles/useBubbleAct';
import { api } from '@/lib/supabase';
import { winners } from '@/list/rules';
import { useList } from '@/list/useList';
import { Winners } from '@/list/Winners';
import { AnyBubble } from '@/looks/AnyBubble';
import { Drift } from '@/looks/Drift';
import { backdropOf, nameFont, themeOf } from '@/looks/looks';
import { MutePanel } from '@/safety/MutePanel';
import { ReportsPanel } from '@/safety/ReportsPanel';
import { colors } from '@/theme';
import { SeasonCard } from '@/titles/SeasonCard';
import { titlesByPerson } from '@/titles/rules';
import { useTitles } from '@/titles/useTitles';
import { AccountRefresh } from '@/ui/AccountRefresh';
import { Backdrop } from '@/ui/Backdrop';
import { Icon } from '@/ui/Icon';
import { Section } from '@/ui/Section';

type Looking = { undated: EventSummary[]; upcoming: EventSummary[]; albums: AlbumCard[] };

/** Everything about a bubble: who is in it, what it has done together, and what its hosts can do next. */
export default function BubbleInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const userId = useAuth().session?.user.id;
  const { act, busy, problem } = useBubbleAct();
  const [issued, setIssued] = useState<Issued | null>(null);
  const [looking, setLooking] = useState<Looking | null>(null);
  // All of these are nice to have here, so a failure is left for their own pages to explain.
  const { page: titles, refresh: refreshTitles } = useTitles(id);
  const { items: list, refresh: refreshList } = useList(id);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void refreshTitles();
      void refreshList();
      Promise.all([api.listEvents(id, 'proposed'), api.listEvents(id, 'upcoming'), api.listAlbums(id)])
        .then(([undated, upcoming, albums]) => live && setLooking({ undated: undated.items, upcoming: upcoming.items, albums }))
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [id, refreshTitles, refreshList]),
  );

  const bubble = account?.bubbles.find((b) => b.id === id);
  // Leaving, closing or being removed makes the bubble disappear from the account.
  if (!bubble || !userId) return <Redirect href="/" />;

  const isAdmin = bubble.role === 'admin';
  const own = !bubble.merge;
  const notes = isAdmin && own && looking ? hostNotes(bubble, looking.undated, looking.upcoming) : [];
  const waiting = isAdmin && own && bubble.referrals.length > 0;

  function follow(note: HostNote) {
    if (note.to === 'plan') router.push({ pathname: '/new-event', params: { bubbleId: id } });
    else router.push({ pathname: '/event/[eventId]', params: note.to });
  }

  return (
    <Backdrop moving={backdropOf(bubble.id, bubble.look)} theme={themeOf(bubble.id, bubble.look)}>
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24, paddingTop: insets.top + 8 }]} keyboardShouldPersistTaps="handled" refreshControl={<AccountRefresh />}>
        <View style={styles.top}>
          <Drift turn={0}>
            <AnyBubble bubble={bubble} size={132} />
          </Drift>
          <Text accessibilityRole="header" style={[styles.name, nameFont(bubble.look.nameStyle, 34)]}>
            {bubble.name}
          </Text>
          {bubble.description ? <Text style={styles.description}>{bubble.description}</Text> : null}
          {isAdmin && own ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push({ pathname: '/customise/[id]', params: { id } })} style={({ pressed }) => [styles.look, pressed && styles.pressed]}>
              <Icon name="paintbrush" size={15} color={colors.ink} />
              <Text style={styles.lookText}>Make it yours</Text>
            </Pressable>
          ) : null}
        </View>

        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
        {issued ? <IssuedCard bubbleName={bubble.name} issued={issued} onDone={() => setIssued(null)} /> : null}

        {waiting || notes.length > 0 ? (
          <Section title="For you as host">
            {waiting ? <ReferralReview bubble={bubble} busy={busy} act={act} onIssued={setIssued} /> : null}
            <HostNotes notes={notes} onPress={follow} />
          </Section>
        ) : null}
        {isAdmin ? <ReportsPanel bubbleId={bubble.id} /> : null}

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

        {own && looking && looking.albums.length > 0 ? (
          <Section title="Nights so far" more={{ label: 'All plans', onPress: () => router.push({ pathname: '/events/[bubbleId]', params: { bubbleId: id, scope: 'past' } }) }}>
            <NightStrip albums={looking.albums.slice(0, 8)} bubble={bubble} onOpen={(eventId) => router.push({ pathname: '/event/[eventId]', params: { eventId } })} />
          </Section>
        ) : null}

        {own && winners(list).length > 0 ? (
          <Section title="Best of the List" more={{ label: 'Everything recommended', onPress: () => router.push({ pathname: '/recommendations/[id]', params: { id } }) }}>
            <Winners items={list} onOpen={() => router.push({ pathname: '/feed/[id]', params: { id, tab: 'list' } })} />
          </Section>
        ) : null}

        {titles && own ? <SeasonCard bubble={bubble} page={titles} onPress={() => router.push({ pathname: '/titles/[bubbleId]', params: { bubbleId: bubble.id } })} /> : null}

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
  lookText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', left: 4, position: 'absolute', width: 44 },
  pressed: { opacity: 0.6 },
  error: { color: colors.danger, fontSize: 15 },
});
