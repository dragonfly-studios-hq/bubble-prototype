import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { ChatLine } from '@/chat/ChatLine';
import { MessageActions, useMessageActions } from '@/chat/MessageActions';
import { repliesLine, rowsOf } from '@/chat/rules';
import { useThread } from '@/chat/useThread';
import { api } from '@/lib/supabase';
import { backdropOf, nameFont, themeOf } from '@/looks/looks';
import { Composer } from '@/messages/Composer';
import { colors } from '@/theme';
import { Backdrop } from '@/ui/Backdrop';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';

/** One message and everything said back to it, so a side conversation doesn't take over the chat. */
export default function Thread() {
  const { messageId, bubbleId } = useLocalSearchParams<{ messageId: string; bubbleId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const userId = useAuth().session?.user.id;
  const thread = useThread(messageId, bubbleId);
  const actions = useMessageActions(thread);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Runs are worked out newest first.
  const rows = useMemo(() => rowsOf([...(thread.messages ?? [])].reverse()).reverse(), [thread.messages]);
  const back = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/feed/[id]', params: { id: bubbleId } }));

  const { messages, rootId } = thread;
  // The message it is about was deleted here, so there is nothing left to answer.
  const gone = messages !== null && messages.length === 0;
  useEffect(() => {
    if (gone) router.replace({ pathname: '/feed/[id]', params: { id: bubbleId } });
  }, [gone, router, bubbleId]);

  const bubble = account?.bubbles.find((b) => b.id === bubbleId);
  if (!bubble || !userId) return <Redirect href="/" />;
  const theme = themeOf(bubble.id, bubble.look);
  const replies = rows.filter((row) => row.message.id !== rootId).length;
  const problem = actions.problem ?? thread.problem;
  return (
    <Backdrop moving={backdropOf(bubble.id, bubble.look)} theme={theme}>
      <View style={[styles.bar, { paddingTop: insets.top }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${bubble.name}`} onPress={back} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Icon name="chevron.left" size={20} color={colors.ink} />
        </Pressable>
        <View style={styles.fill}>
          <Text accessibilityRole="header" style={styles.title}>
            Thread
          </Text>
          <Text numberOfLines={1} style={[styles.under, nameFont(bubble.look.nameStyle, 13)]}>
            {bubble.name}
          </Text>
        </View>
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.fill, { marginBottom: insets.bottom }]}>
        {messages === null ? (
          <View style={styles.center}>
            {problem ? (
              <>
                <Text style={styles.copy}>{problem}</Text>
                <Button label="Try again" onPress={() => void thread.refresh()} />
              </>
            ) : (
              <ActivityIndicator color={colors.brand} />
            )}
          </View>
        ) : (
          <ScrollView ref={scroll} contentContainerStyle={styles.list} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} style={styles.fill}>
            {rows.map((row) => (
              <View key={row.message.id}>
                <ChatLine
                  onChange={thread.replace}
                  onMenu={() => actions.setMenu(row.message)}
                  onReact={(key, on) => actions.react(row.message.id, key, on)}
                  onStale={() => void thread.refresh()}
                  rootId={rootId}
                  row={row.message.id === rootId ? { ...row, first: true, last: true } : row}
                  theme={theme}
                  userId={userId}
                />
                {row.message.id === rootId ? (
                  <View style={styles.divide}>
                    <Text style={styles.count}>{replies === 0 ? 'No replies yet' : repliesLine(replies)}</Text>
                    <View style={styles.rule} />
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>
        )}
        {messages !== null && problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
        <Composer
          name="the thread"
          onSend={async (draft) => thread.sent(await api.sendChat({ bubbleId: bubble.id, replyToId: rootId, ...draft }))}
          scope={rootId}
          target={bubble.id}
          tint={{ background: theme.mine, text: theme.onMine }}
        />
      </KeyboardAvoidingView>
      <MessageActions actions={actions} bubble={bubble} userId={userId} />
    </Backdrop>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', gap: 4, paddingBottom: 6, paddingLeft: 4, paddingRight: 16 },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  title: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  under: { color: colors.quiet },
  list: { paddingBottom: 12, paddingTop: 4 },
  divide: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingBottom: 4, paddingHorizontal: 16, paddingTop: 14 },
  count: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
  rule: { backgroundColor: colors.edge, flex: 1, height: StyleSheet.hairlineWidth },
  center: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 28 },
  copy: { color: colors.quiet, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 14, paddingHorizontal: 16, paddingVertical: 4 },
  pressed: { opacity: 0.6 },
});
