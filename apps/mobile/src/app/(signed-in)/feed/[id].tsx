import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { BubbleHeader, CoverIcon } from '@/bubbles/BubbleHeader';
import type { BubbleTab } from '@/bubbles/rules';
import { useBubbleActivity } from '@/bubbles/useBubbleActivity';
import { ChatTab } from '@/chat/ChatTab';
import { PlansTab } from '@/events/PlansTab';
import { PostsTab } from '@/feed/PostsTab';
import { api } from '@/lib/supabase';
import { ListTab } from '@/list/ListTab';
import { themeOf } from '@/looks/looks';
import { TodayStrip } from '@/questions/TodayStrip';
import { useQuestions } from '@/questions/useQuestions';
import { Backdrop } from '@/ui/Backdrop';
import { Segments } from '@/ui/Segments';

/** One bubble, in its own colours: the chat first, with the List, plans and posts beside it. */
export default function BubbleScreen() {
  const { id, tab: asked } = useLocalSearchParams<{ id: string; tab?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { account, refresh: refreshAccount } = useAccount();
  const { session } = useAuth();
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const [tab, setTab] = useState<BubbleTab>(asked === 'posts' || asked === 'plans' || asked === 'list' ? asked : 'chat');
  const [focused, setFocused] = useState(false);
  const { questions, refresh: refreshQuestion } = useQuestions(id);
  const question = questions[0];

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void refreshActivity();
      void refreshQuestion();
      return () => setFocused(false);
    }, [refreshActivity, refreshQuestion]),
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
  if (!bubble || !userId) return <Redirect href="/" />;

  const theme = themeOf(bubble.id, bubble.look);
  const entry = activity.get(id);
  // Posts and plans share one marker, so what is new is shown on whichever had the latest.
  const planned = entry?.last?.kind === 'event';
  const tabs = [
    { key: 'chat', label: 'Chat', count: tab === 'chat' ? 0 : entry?.chat.unread },
    { key: 'list', label: 'List' },
    { key: 'plans', label: 'Plans', count: tab === 'chat' && planned ? entry?.unread : 0 },
    { key: 'posts', label: 'Posts', count: tab === 'chat' && !planned ? entry?.unread : 0 },
  ] as const;

  return (
    <Backdrop theme={theme}>
      <BubbleHeader
        bubble={bubble}
        members={bubble.members}
        top={insets.top}
        left={<CoverIcon icon="chevron.left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
        right={
          <>
            {bubble.role === 'admin' ? (
              <CoverIcon icon="paintbrush" label="Make it yours" onPress={() => router.push({ pathname: '/customise/[id]', params: { id } })} />
            ) : null}
            <CoverIcon icon="ellipsis" label="Members and settings" onPress={() => router.push({ pathname: '/bubble/[id]', params: { id } })} />
          </>
        }
        onPress={() => router.push({ pathname: '/bubble/[id]', params: { id } })}
      />
      <View style={styles.tabs}>
        <Segments<BubbleTab> label="In this bubble" role="tab" options={tabs} value={tab} onChange={setTab} />
      </View>
      {question && tab === 'chat' ? <TodayStrip question={question} onPress={() => router.push({ pathname: '/question/[bubbleId]', params: { bubbleId: id } })} /> : null}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.fill, { marginBottom: insets.bottom }]}>
        <View style={styles.fill}>
          {/* The chat stays in place behind the other tabs, so a half-written message is still there on the way back. */}
          <View style={tab === 'chat' ? styles.fill : styles.away}>
            <ChatTab bubble={bubble} userId={userId} theme={theme} watching={focused && tab === 'chat'} onGone={onGone} />
          </View>
          {tab === 'list' ? <ListTab bubble={bubble} userId={userId} onGone={onGone} /> : null}
          {tab === 'posts' ? <PostsTab bubble={bubble} onSeen={markSeen} onGone={onGone} /> : null}
          {tab === 'plans' ? <PlansTab bubble={bubble} onSeen={markSeen} onGone={onGone} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  away: { display: 'none' },
  tabs: { paddingHorizontal: 12, paddingTop: 10 },
});
