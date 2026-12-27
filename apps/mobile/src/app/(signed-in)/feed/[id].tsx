import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { BubbleHeader, CoverIcon } from '@/bubbles/BubbleHeader';
import { asTab, type BubbleTab } from '@/bubbles/rules';
import { useBubbleMenu } from '@/bubbles/useBubbleMenu';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { ChatTab } from '@/chat/ChatTab';
import { DownStrip } from '@/down/DownStrip';
import { useDown } from '@/down/useDown';
import { PlansTab } from '@/events/PlansTab';
import { Chips } from '@/feed/Chips';
import { PostsTab } from '@/feed/PostsTab';
import { api } from '@/lib/supabase';
import { ListTab } from '@/list/ListTab';
import { LoreTab } from '@/lore/LoreTab';
import { backdropOf, themeOf } from '@/looks/looks';
import { popsLine } from '@/merges/rules';
import { TodayStrip } from '@/questions/TodayStrip';
import { useQuestions } from '@/questions/useQuestions';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { SmallButton } from '@/ui/SmallButton';
import { Segments } from '@/ui/Segments';
import { useNow } from '@/ui/useNow';

/** One bubble, in its own colours: the chat first, with the List, plans and Lore beside it. */
export default function BubbleScreen() {
  const { id, tab: asked } = useLocalSearchParams<{ id: string; tab?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [cover, setCover] = useState(0);
  const { account, refresh: refreshAccount } = useAccount();
  const { session } = useAuth();
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const [tab, setTab] = useState<BubbleTab>(asTab(asked));
  const [focused, setFocused] = useState(false);
  const { questions, refresh: refreshQuestion } = useQuestions(id);
  const question = questions[0];
  const { down, refresh: refreshDown, change: setDown } = useDown(id);
  const now = useNow();

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void refreshActivity();
      void refreshQuestion();
      void refreshDown();
      return () => setFocused(false);
    }, [refreshActivity, refreshQuestion, refreshDown]),
  );
  // Only a marker, so failing is fine.
  const markSeen = useCallback(() => {
    api
      .markBubbleSeen(id)
      .then(refreshActivity)
      .catch(() => undefined);
  }, [id, refreshActivity]);
  const onGone = useCallback(() => void refreshAccount(), [refreshAccount]);

  const bubble = account?.bubbles.find((b) => b.id === id);
  const userId = session?.user.id;
  const extras = useBubbleMenu(bubble, down, (on) => void setDown(on));
  if (!bubble || !userId) return <Redirect href="/" />;

  const theme = themeOf(bubble.id, bubble.look);
  const entry = activity.get(id);
  // Posts and plans share one marker, so what is new is shown on whichever had the latest.
  const planned = entry?.last?.kind === 'event';
  const newPosts = !planned ? (entry?.unread ?? 0) : 0;
  const plans = { key: 'plans', label: 'Plans', count: tab === 'chat' && planned ? entry?.unread : 0 } as const;
  const all = [
    { key: 'chat', label: 'Chat', count: tab === 'chat' ? 0 : entry?.chat.unread },
    { key: 'list', label: 'List' },
    plans,
    { key: 'lore', label: 'Lore', count: tab === 'chat' ? newPosts : 0 },
  ] as const;
  // A merge is one night long, so it has a chat and a plan and nothing to keep up.
  const tabs = bubble.merge ? [all[0], plans] : all;
  const at: BubbleTab = bubble.merge && tab !== 'plans' ? 'chat' : tab;

  return (
    <Backdrop below={cover} moving={backdropOf(bubble.id, bubble.look)} theme={theme}>
      <View onLayout={({ nativeEvent }) => setCover(nativeEvent.layout.height)}>
        <BubbleHeader
          bubble={bubble}
          members={bubble.members}
          top={insets.top}
          left={<CoverIcon icon="chevron.left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
          right={
            <>
              {bubble.role === 'admin' && !bubble.merge ? (
                <CoverIcon icon="paintbrush" label="Make it yours" onPress={() => router.push({ pathname: '/customise/[id]', params: { id } })} />
              ) : null}
              <CoverIcon icon="ellipsis" label="Members and settings" onPress={() => router.push({ pathname: '/bubble/[id]', params: { id } })} />
            </>
          }
          onPress={() => router.push({ pathname: '/bubble/[id]', params: { id } })}
        />
      </View>
      <View style={styles.tabs}>
        <Segments<BubbleTab> label="In this bubble" role="tab" options={tabs} value={at === 'posts' ? 'lore' : at} onChange={setTab} />
      </View>
      {/* Only ever one line above the chat, whichever matters most right now. */}
      {at !== 'chat' ? null : bubble.merge ? (
        <Text style={styles.pops}>{popsLine(bubble.merge, now)}</Text>
      ) : down?.on ? (
        <DownStrip down={down} onPlan={() => router.push({ pathname: '/new-event', params: { bubbleId: id, tonight: '1' } })} onTakeBack={() => void setDown(false)} />
      ) : question ? (
        <TodayStrip question={question} onPress={() => router.push({ pathname: '/question/[bubbleId]', params: { bubbleId: id } })} />
      ) : null}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.fill, { marginBottom: at === 'lore' ? 0 : insets.bottom }]}>
        <View style={styles.fill}>
          {/* The chat stays in place behind the other tabs, so a half-written message is still there on the way back. */}
          <View style={at === 'chat' ? styles.fill : styles.away}>
            <ChatTab bubble={bubble} userId={userId} theme={theme} extras={extras} watching={focused && at === 'chat'} onGone={onGone} />
          </View>
          {at === 'list' ? <ListTab bubble={bubble} userId={userId} onGone={onGone} /> : null}
          {at === 'lore' || at === 'posts' ? (
            <View style={styles.kept}>
              <Chips<BubbleTab>
                label="Lore or posts"
                options={[
                  { key: 'lore', label: 'Lore' },
                  { key: 'posts', label: at === 'lore' && newPosts > 0 ? `Posts (${newPosts} new)` : 'Posts' },
                ]}
                value={at}
                onChange={setTab}
              />
              {at === 'lore' ? (
                <SmallButton label="Write it down" name="Write down some Lore" quiet onPress={() => router.push({ pathname: '/keep/[bubbleId]', params: { bubbleId: id } })} />
              ) : null}
            </View>
          ) : null}
          {at === 'lore' ? <LoreTab bubble={bubble} userId={userId} onGone={onGone} /> : null}
          {at === 'posts' ? <PostsTab bubble={bubble} onSeen={markSeen} onGone={onGone} /> : null}
          {at === 'plans' ? <PlansTab bubble={bubble} onSeen={markSeen} onGone={onGone} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  away: { display: 'none' },
  tabs: { paddingHorizontal: 12, paddingTop: 10 },
  pops: { color: colors.quiet, fontSize: 14, paddingBottom: 4, paddingHorizontal: 18, paddingTop: 12 },
  kept: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6, paddingHorizontal: 16, paddingTop: 12 },
});
