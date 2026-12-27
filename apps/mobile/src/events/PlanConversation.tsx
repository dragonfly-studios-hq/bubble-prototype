import { toBubbleError, type PostThread, type Reply, type ReportTarget } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { ReplyComposer } from '@/feed/ReplyComposer';
import { ReplyRow } from '@/feed/ReplyRow';
import { canDelete, threadReplies } from '@/feed/rules';
import { useLive } from '@/live/LiveProvider';
import { api } from '@/lib/supabase';
import { ReportSheet } from '@/safety/ReportSheet';
import { colors } from '@/theme';
import { useAction } from '@/ui/useAction';

/** The plan's post, where the host's description and everyone's replies live. Null until loaded, or for a repeating plan. */
export function usePlanThread(postId: string | null | undefined) {
  const [thread, setThread] = useState<PostThread | null>(null);
  const refresh = useCallback(async () => {
    if (!postId) return;
    try {
      setThread(await api.getPost(postId));
    } catch (error) {
      // A thread that fails to refresh keeps what is already on screen.
      void toBubbleError(error);
    }
  }, [postId]);
  useEffect(() => {
    if (!postId) return;
    let live = true;
    api
      .getPost(postId)
      .then((next) => live && setThread(next))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [postId]);
  useLive(['feed', 'members'], () => void refresh());
  return { thread, refresh };
}

type Props = {
  thread: PostThread;
  userId: string;
  isAdmin: boolean;
  refresh(): Promise<void>;
  /** Pinned items, shown above the replies. */
  pinned?: ReactNode;
};

const confirm = (title: string, action: string, onConfirm: () => void) =>
  Alert.alert(title, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);

/** A plan's replies: pinned polls first, then the conversation, with a box to reply. */
export function PlanConversation({ thread, userId, isAdmin, refresh, pinned }: Props) {
  const router = useRouter();
  const action = useAction();
  const [replyingTo, setReplyingTo] = useState<Reply | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const { post, replies } = thread;

  return (
    <View style={styles.wrap}>
      <Text accessibilityRole="header" style={styles.title}>
        {replies.length === 0 ? 'Replies' : `Replies (${replies.length})`}
      </Text>
      {pinned}
      {replies.length === 0 ? <Text style={styles.empty}>No replies yet. Say what you’re thinking.</Text> : null}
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
              void action.run(async () => {
                await api.deleteReply(reply.id);
                if (replyingTo?.id === reply.id) setReplyingTo(null);
                await refresh();
              });
            })
          }
          onToggle={(key, on) =>
            void action.run(async () => {
              await api.setReaction({ replyId: reply.id }, key, on);
              await refresh();
            })
          }
        />
      ))}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
      <ReplyComposer postId={post.id} replyingTo={replyingTo} onCancelReplyingTo={() => setReplyingTo(null)} onSent={refresh} />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  empty: { color: colors.quiet, fontSize: 15 },
  error: { color: colors.danger, fontSize: 15 },
});
