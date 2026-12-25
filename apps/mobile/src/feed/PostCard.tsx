import type { Post, ReactionKey } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { ReactionBar } from './ReactionBar';
import { activityHeadline, formatWhen, kindLabel, postSummary, VERDICTS } from './rules';

type Props = {
  post: Post;
  /** Opens the thread. Omit on the thread screen itself. */
  onOpen?(): void;
  onToggle(key: ReactionKey, on: boolean): void;
  /** Starts a private message to the author about this post. Omit on your own posts. */
  onReplyPrivately?(): void;
  /** Opens the report form. Omit on your own posts. */
  onReport?(): void;
  busy?: boolean;
};

export function PostCard({ post, onOpen, onToggle, onReplyPrivately, onReport, busy }: Props) {
  const lines = useLines();
  const major = post.kind === 'major_update';
  const headline = activityHeadline(post);
  const verdict = post.activity?.verdict ? VERDICTS.find((v) => v.key === post.activity?.verdict) : null;
  const replies = `${post.replyCount} ${post.replyCount === 1 ? 'reply' : 'replies'}`;
  return (
    <View style={[styles.card, major && [styles.major, lines.chosen]]}>
      <Pressable
        accessibilityRole={onOpen ? 'button' : undefined}
        accessibilityLabel={onOpen ? `Post by ${post.authorName}: ${postSummary(post)}` : undefined}
        disabled={!onOpen}
        onPress={onOpen}
        style={styles.main}>
        <View style={styles.head}>
          <Text style={styles.author}>{post.authorName}</Text>
          <Text style={styles.when}>
            {formatWhen(post.createdAt)}
            {post.editedAt ? ' · Edited' : ''}
          </Text>
        </View>
        {major ? <Text style={styles.badge}>{kindLabel(post.kind)}</Text> : null}
        {headline ? <Text style={styles.headline}>{headline}</Text> : null}
        {verdict ? (
          <Text style={styles.verdict}>
            {verdict.mark} {verdict.label}
          </Text>
        ) : null}
        {post.body ? <Text style={styles.body}>{post.body}</Text> : null}
      </Pressable>
      <MediaGrid attachments={post.attachments} />
      <ReactionBar reactions={post.reactions} disabled={busy} onToggle={onToggle} />
      {onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${replies}. Open thread`} onPress={onOpen} hitSlop={6}>
          <Text style={styles.replies}>{post.replyCount === 0 ? 'Reply' : replies}</Text>
        </Pressable>
      ) : null}
      {onReplyPrivately ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Reply privately to ${post.authorName}`} onPress={onReplyPrivately} hitSlop={6}>
          <Text style={styles.replies}>Reply privately</Text>
        </Pressable>
      ) : null}
      {onReport ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Report post by ${post.authorName}`} onPress={onReport} hitSlop={6}>
          <Text style={styles.report}>Report</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 12, padding: 16 },
  major: { borderWidth: 1.5 },
  main: { gap: 6 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  author: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  when: { color: colors.quiet, fontSize: 13 },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.wash, borderRadius: 8, color: colors.brand, fontSize: 12, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  headline: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  verdict: { alignSelf: 'flex-start', backgroundColor: colors.wash, borderRadius: 8, color: colors.brand, fontSize: 14, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  replies: { color: colors.brand, fontSize: 15, fontWeight: '600' },
  report: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
});
