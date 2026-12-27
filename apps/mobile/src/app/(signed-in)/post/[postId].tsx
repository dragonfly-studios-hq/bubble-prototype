import { schemas, toBubbleError, type PostThread, type Reply, type ReportTarget } from '@bubble/shared';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { PostCard } from '@/feed/PostCard';
import { ReplyComposer } from '@/feed/ReplyComposer';
import { ReplyRow } from '@/feed/ReplyRow';
import { canDelete, canEdit, threadReplies } from '@/feed/rules';
import { RatingPicker } from '@/feed/RatingPicker';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { useAction } from '@/ui/useAction';

type Load = { status: 'loading' } | { status: 'ready'; thread: PostThread } | { status: 'gone' } | { status: 'error'; problem: string };

async function loadThread(postId: string): Promise<Load> {
  try {
    return { status: 'ready', thread: await api.getPost(postId) };
  } catch (error) {
    const failure = toBubbleError(error);
    // A removed post, or a bubble the person has left, looks the same from here.
    if (failure.code === 'not_found' || failure.code === 'forbidden') return { status: 'gone' };
    return { status: 'error', problem: failure.message };
  }
}

const confirm = (title: string, action: string, onConfirm: () => void) =>
  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);

export default function PostThreadScreen() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const router = useRouter();
  const { account } = useAccount();
  const { session } = useAuth();
  const action = useAction();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Reply | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [editProblem, setEditProblem] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);

  const fetchThread = useCallback(async () => {
    const next = await loadThread(postId);
    setLoad((current) => (next.status === 'error' && current.status === 'ready' ? current : next));
  }, [postId]);

  useEffect(() => {
    let live = true;
    loadThread(postId).then((next) => live && setLoad(next));
    return () => {
      live = false;
    };
  }, [postId]);

  useLive(['feed', 'members'], () => void fetchThread());

  const userId = session?.user.id;
  if (load.status === 'gone') {
    return (
      <SafeAreaView style={styles.screen}>
        <Stack.Screen options={{ title: 'Post' }} />
        <View style={styles.center}>
          <Text accessibilityRole="header" style={styles.title}>
            This post isn’t available
          </Text>
          <Text style={styles.copy}>It may have been deleted, or you may no longer be in this bubble.</Text>
          <Button label="Back to feed" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }
  if (load.status !== 'ready' || !userId) {
    return (
      <SafeAreaView style={styles.screen}>
        <Stack.Screen options={{ title: 'Post' }} />
        <View style={styles.center}>
          {load.status === 'error' ? (
            <>
              <Text style={styles.copy}>{load.problem}</Text>
              <Button label="Try again" onPress={() => void fetchThread()} />
            </>
          ) : (
            <ActivityIndicator color={colors.brand} size="large" />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const { post, replies } = load.thread;
  if (post.plan) return <Redirect href={{ pathname: '/event/[eventId]', params: { eventId: post.plan.id } }} />;
  const isAdmin = account?.bubbles.find((b) => b.id === post.bubbleId)?.role === 'admin';
  const update = (work: () => Promise<void>) =>
    action.run(work, (error) => {
      if (error.code === 'not_found' || error.code === 'version_conflict') void fetchThread();
    });

  async function onRefresh() {
    setRefreshing(true);
    try {
      await fetchThread();
    } finally {
      setRefreshing(false);
    }
  }

  async function saveEdit() {
    // A post with photos or videos doesn't need text, so it may be emptied.
    const optional = post.kind === 'activity' || post.attachments.length > 0;
    const parsed = (optional ? schemas.activityComment : schemas.postBody).safeParse(draft);
    if (!parsed.success) {
      setEditProblem(parsed.error.issues[0]?.message ?? 'Check your post and try again.');
      return;
    }
    setEditProblem(null);
    const ok = await update(async () => {
      await api.editPost(post.id, parsed.data, post.version);
      await fetchThread();
    });
    if (ok) setDraft(null);
  }

  const patch = (change: (thread: PostThread) => PostThread) =>
    setLoad((current) => (current.status === 'ready' ? { status: 'ready', thread: change(current.thread) } : current));

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <Stack.Screen options={{ title: `${post.authorName}’s post` }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.body}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}>
          {draft === null ? (
            <PostCard
              post={post}
              busy={action.busy}
              onReplyPrivately={
                post.authorId === userId
                  ? undefined
                  : () => router.push({ pathname: '/messages/[userId]', params: { userId: post.authorId, postId: post.id, about: `${post.authorName}’s post` } })
              }
              onReport={post.authorId === userId ? undefined : () => setReporting({ postId: post.id })}
              onToggle={(key, on) =>
                void update(async () => {
                  const reactions = await api.setReaction({ postId: post.id }, key, on);
                  patch((thread) => ({ ...thread, post: { ...thread.post, reactions } }));
                })
              }
            />
          ) : (
            <View style={styles.editor}>
              <Field label="Edit your post" maxLength={2000} multiline onChangeText={setDraft} value={draft} />
              {editProblem ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {editProblem}
                </Text>
              ) : null}
              <Button label="Save" busy={action.busy} onPress={saveEdit} />
              <Button label="Cancel" variant="quiet" onPress={() => setDraft(null)} />
            </View>
          )}

          {draft === null && (canEdit(post, userId) || canDelete(post, userId, isAdmin)) ? (
            <View style={styles.owner}>
              {canEdit(post, userId) ? <Button label="Edit post" variant="quiet" onPress={() => setDraft(post.body)} /> : null}
              {canDelete(post, userId, isAdmin) ? (
                <Button
                  label="Delete post"
                  variant="danger"
                  onPress={() =>
                    confirm('Delete this post?', 'Delete post', () => {
                      void update(async () => {
                        await api.deletePost(post.id);
                        router.back();
                      });
                    })
                  }
                />
              ) : null}
            </View>
          ) : null}

          {draft === null && post.activity && post.activity.type !== 'ask' && canEdit(post, userId) ? (
            <View style={styles.recommendation}>
              <Button
                label={post.activity.rating ? 'Change rating' : 'Add a rating'}
                variant="quiet"
                onPress={() => setPicking((open) => !open)}
              />
              {picking ? (
                <>
                  <RatingPicker
                    value={post.activity.rating ?? 0}
                    disabled={action.busy}
                    onChange={(rating) =>
                      void update(async () => {
                        const next = await api.setRating(post.id, rating, post.version);
                        patch((thread) => ({ ...thread, post: next }));
                        setPicking(false);
                      })
                    }
                  />
                  {post.activity.rating ? (
                    <Button
                      label="Remove rating"
                      variant="quiet"
                      onPress={() =>
                        void update(async () => {
                          const next = await api.setRating(post.id, null, post.version);
                          patch((thread) => ({ ...thread, post: next }));
                          setPicking(false);
                        })
                      }
                    />
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}

          {action.problem ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {action.problem}
            </Text>
          ) : null}

          <Text accessibilityRole="header" style={styles.section}>
            {replies.length === 0 ? 'No replies yet' : `Replies (${replies.length})`}
          </Text>
          {threadReplies(replies).map(({ reply, nested }) => (
            <ReplyRow
              key={reply.id}
              reply={reply}
              nested={nested}
              busy={action.busy}
              canDelete={canDelete(reply, userId, isAdmin)}
              onReply={nested ? undefined : () => setReplyingTo(reply)}
              onReplyPrivately={
                reply.authorId === userId
                  ? undefined
                  : () => router.push({ pathname: '/messages/[userId]', params: { userId: reply.authorId, replyId: reply.id, about: `${reply.authorName}’s reply` } })
              }
              onReport={reply.authorId === userId ? undefined : () => setReporting({ replyId: reply.id })}
              onDelete={() =>
                confirm('Delete this reply?', 'Delete reply', () => {
                  void update(async () => {
                    await api.deleteReply(reply.id);
                    if (replyingTo?.id === reply.id) setReplyingTo(null);
                    await fetchThread();
                  });
                })
              }
              onToggle={(key, on) =>
                void update(async () => {
                  const reactions = await api.setReaction({ replyId: reply.id }, key, on);
                  patch((thread) => ({ ...thread, replies: thread.replies.map((r) => (r.id === reply.id ? { ...r, reactions } : r)) }));
                })
              }
            />
          ))}

          <ReplyComposer postId={post.id} replyingTo={replyingTo} onCancelReplyingTo={() => setReplyingTo(null)} onSent={fetchThread} />
        </ScrollView>
      </KeyboardAvoidingView>
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  body: { gap: 14, padding: 20, paddingBottom: 40 },
  center: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 18 },
  editor: { gap: 8 },
  owner: { flexDirection: 'row', justifyContent: 'space-between' },
  recommendation: { gap: 8 },
  section: { color: colors.ink, fontSize: 18, fontWeight: '700', marginTop: 6 },
  error: { color: '#b3261e', fontSize: 15 },
});
