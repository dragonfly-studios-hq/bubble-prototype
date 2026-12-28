import type { ReportTarget } from '@bubble/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, type AlertButton, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { useAction } from '@/ui/useAction';
import { DmComposer, type PrivateReply } from '@/messages/DmComposer';
import { MessageBubble } from '@/messages/MessageBubble';
import { IntroCard } from '@/introductions/IntroCard';
import { ReportSheet } from '@/safety/ReportSheet';
import { sendBlockReason } from '@/messages/rules';
import { useConversation } from '@/messages/useConversation';

type Params = { userId: string; postId?: string; replyId?: string; chatId?: string; about?: string };

export default function Conversation() {
  const params = useLocalSearchParams<Params>();
  const router = useRouter();
  const { session } = useAuth();
  const myId = session?.user.id ?? null;
  const convo = useConversation(params.userId);
  const block = useAction();
  const [refreshing, setRefreshing] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  // A private reply starts from a post, a reply or a chat message; sending, or dropping it, makes later messages ordinary.
  const [replyingTo, setReplyingTo] = useState<PrivateReply | null>(
    params.postId || params.replyId || params.chatId ? { postId: params.postId ?? null, replyId: params.replyId ?? null, chatId: params.chatId ?? null, label: params.about ?? 'this post' } : null,
  );

  const { thread } = convo;
  const name = thread?.other.displayName ?? 'Message';

  async function toggleBlock() {
    if (!thread) return;
    const next = !thread.blockedByMe;
    const ok = await block.run(async () => {
      await api.setBlock(thread.other.userId, next);
      await convo.refresh();
    });
    if (!ok) Alert.alert(next ? 'Couldn’t block' : 'Couldn’t unblock', 'Try again.');
  }

  function confirmBlock() {
    if (!thread) return;
    const blocked = thread.blockedByMe;
    Alert.alert(blocked ? `Unblock ${name}?` : `Block ${name}?`, blocked ? 'You will be able to message each other again if you’re still connected.' : 'Neither of you will be able to send new messages. Past messages stay readable. They won’t be told you blocked them.', [
      { text: 'Cancel', style: 'cancel' },
      { text: blocked ? 'Unblock' : 'Block', style: blocked ? 'default' : 'destructive', onPress: () => void toggleBlock() },
    ]);
  }

  function confirmRemove() {
    if (!thread) return;
    Alert.alert(`Remove connection with ${name}?`, 'You’ll no longer be able to message each other unless you share a bubble. Past messages stay readable.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void block.run(async () => {
            const result = await api.removeConnection(thread.other.userId);
            if (result.stillConnected) Alert.alert('Connection removed', `You still share a bubble with ${name}, so you can keep messaging.`);
            await convo.refresh();
          }),
      },
    ]);
  }

  function openMenu() {
    if (!thread) return;
    const options: AlertButton[] = [];
    if (thread.canSend) {
      options.push({ text: 'Introduce to someone…', onPress: () => router.push({ pathname: '/introduce/[userId]', params: { userId: thread.other.userId, name } }) });
    }
    if (thread.introduced) options.push({ text: 'Remove connection', style: 'destructive', onPress: confirmRemove });
    options.push({ text: thread.blockedByMe ? 'Unblock' : 'Block', style: thread.blockedByMe ? 'default' : 'destructive', onPress: confirmBlock });
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(name, undefined, options);
  }

  async function onRefresh() {
    setRefreshing(true);
    try {
      await convo.refresh();
    } finally {
      setRefreshing(false);
    }
  }

  if (convo.status === 'gone') {
    return (
      <SafeAreaView style={styles.screen}>
        <Stack.Screen options={{ title: 'Message' }} />
        <View style={styles.center}>
          <Text accessibilityRole="header" style={styles.title}>
            This conversation isn’t available
          </Text>
          <Text style={styles.copy}>You may no longer be connected with this person.</Text>
          <Button label="Back" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }
  if (!thread || !myId) {
    return (
      <SafeAreaView style={styles.screen}>
        <Stack.Screen options={{ title: 'Message' }} />
        <View style={styles.center}>
          {convo.status === 'error' ? (
            <>
              <Text style={styles.copy}>{convo.problem}</Text>
              <Button label="Try again" onPress={() => void convo.refresh()} />
            </>
          ) : (
            <ActivityIndicator color={colors.brand} size="large" />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const reason = sendBlockReason(thread);
  const shownProblem = block.problem ?? convo.problem;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen
        options={{
          title: name,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${name}`} hitSlop={10} onPress={openMenu}>
              <Text style={styles.menu}>•••</Text>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0} style={styles.flex}>
        <FlatList
          // Newest first, drawn from the bottom, so older messages load as the person scrolls up.
          inverted
          data={convo.messages}
          keyExtractor={(message) => message.id}
          renderItem={({ item }) => (
            <MessageBubble
              message={item}
              mine={item.senderId === myId}
              onReport={item.senderId === myId ? undefined : () => setReporting({ messageId: item.id })}
            />
          )}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void convo.loadOlder()}
          onEndReachedThreshold={0.4}
          onRefresh={onRefresh}
          refreshing={refreshing}
          ListFooterComponent={
            convo.loadingOlder ? (
              <ActivityIndicator color={colors.brand} />
            ) : thread.introduction && convo.nextBefore === null ? (
              <IntroCard introduction={thread.introduction} name={name} />
            ) : undefined
          }
          ListHeaderComponent={
            shownProblem ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {shownProblem}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            thread.introduction ? undefined : (
              <Text style={[styles.copy, styles.flip]}>No messages yet. Say hello to {name}.</Text>
            )
          }
        />
        {reason ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{reason}</Text>
            {thread.blockedByMe ? <Button label={`Unblock ${name}`} variant="quiet" busy={block.busy} onPress={() => void toggleBlock()} /> : null}
          </View>
        ) : (
          <DmComposer
            recipientId={thread.other.userId}
            recipientName={name}
            replyingTo={replyingTo}
            onDropReply={() => setReplyingTo(null)}
            onSent={convo.sent}
          />
        )}
      </KeyboardAvoidingView>
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  list: { gap: 12, padding: 16 },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 18 },
  // An inverted list flips its children, so empty text is flipped back to read normally.
  flip: { textAlign: 'center', transform: [{ scaleY: -1 }] },
  error: { color: colors.danger, fontSize: 15 },
  menu: { color: colors.brand, fontSize: 20, fontWeight: '700' },
  notice: { backgroundColor: colors.wash, gap: 4, padding: 16 },
  noticeText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
});
