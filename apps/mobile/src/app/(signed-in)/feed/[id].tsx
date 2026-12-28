import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { BubbleBar } from '@/bubbles/BubbleBar';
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
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { SmallButton } from '@/ui/SmallButton';
import { useNow } from '@/ui/useNow';

const TITLES: Record<BubbleTab, string | undefined> = { chat: undefined, list: 'The List', plans: 'Plans', lore: 'Lore', albums: 'Lore', posts: 'Lore' };

/** One bubble, in its own colours. It opens on the chat; the List, plans and Lore are pages of their own, opened from its info page. */
export default function BubbleScreen() {
  const { id, tab: asked } = useLocalSearchParams<{ id: string; tab?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { account, refresh: refreshAccount } = useAccount();
  const { session } = useAuth();
  const { activity, refresh: refreshActivity } = useBubbleActivity();
  const [tab, setTab] = useState<BubbleTab>(asTab(asked));
  const [focused, setFocused] = useState(false);
  // Making a plan comes back here and asks for the chat.
  const [shownFor, setShownFor] = useState(asked);
  if (asked !== shownFor) {
    setShownFor(asked);
    setTab(asTab(asked));
  }
  const { down, refresh: refreshDown, change: setDown } = useDown(id);
  const now = useNow();

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void refreshActivity();
      void refreshDown();
      return () => setFocused(false);
    }, [refreshActivity, refreshDown]),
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
  const newPosts = entry?.last?.kind === 'event' ? 0 : (entry?.unread ?? 0);
  // A merge is one night long, so it has a chat and a plan and nothing to keep up.
  const at: BubbleTab = bubble.merge && tab !== 'plans' ? 'chat' : tab;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Backdrop moving={backdropOf(bubble.id, bubble.look)} theme={theme}>
      <BubbleBar bubble={bubble} onBack={back} onPress={at === 'chat' ? () => router.push({ pathname: '/bubble/[id]', params: { id } }) : back} title={TITLES[at]} top={insets.top} />
      {/* Only ever one line above the chat, and only when something is on. */}
      {at !== 'chat' ? null : bubble.merge ? (
        <Text style={styles.pops}>{popsLine(bubble.merge, now)}</Text>
      ) : down?.on ? (
        <DownStrip down={down} onPlan={() => router.push({ pathname: '/new-event', params: { bubbleId: id, tonight: '1' } })} onTakeBack={() => void setDown(false)} />
      ) : null}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.fill, { marginBottom: at === 'lore' || at === 'albums' ? 0 : insets.bottom }]}>
        <View style={styles.fill}>
          {at === 'chat' ? <ChatTab bubble={bubble} userId={userId} theme={theme} extras={extras} watching={focused} onGone={onGone} /> : null}
          {at === 'list' ? <ListTab bubble={bubble} userId={userId} onGone={onGone} /> : null}
          {at === 'lore' || at === 'albums' || at === 'posts' ? (
            <View style={styles.kept}>
              <Chips<BubbleTab>
                label="Lore, albums or The Tea"
                options={[
                  { key: 'lore', label: 'Lore' },
                  { key: 'albums', label: 'Albums' },
                  { key: 'posts', label: at !== 'posts' && newPosts > 0 ? `The Tea (${newPosts} new)` : 'The Tea' },
                ]}
                value={at}
                onChange={setTab}
              />
              {at === 'lore' ? (
                <SmallButton label="Write it down" name="Write down some Lore" quiet onPress={() => router.push({ pathname: '/keep/[bubbleId]', params: { bubbleId: id } })} />
              ) : null}
            </View>
          ) : null}
          {at === 'lore' || at === 'albums' ? <LoreTab bubble={bubble} albumsOnly={at === 'albums'} userId={userId} onGone={onGone} /> : null}
          {at === 'posts' ? <PostsTab bubble={bubble} onSeen={markSeen} onGone={onGone} /> : null}
          {at === 'plans' ? <PlansTab bubble={bubble} onSeen={markSeen} onGone={onGone} /> : null}
        </View>
      </KeyboardAvoidingView>
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pops: { color: colors.quiet, fontSize: 14, paddingBottom: 4, paddingHorizontal: 18, paddingTop: 12 },
  kept: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 6, paddingHorizontal: 16, paddingTop: 12 },
});
