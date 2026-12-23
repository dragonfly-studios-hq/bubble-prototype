import type { Post, ReactionKey } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { ReactionBar } from './ReactionBar';
import { formatWhen, kindLabel } from './rules';

type Props = {
  post: Post;
  /** Opens the thread. Omit on the thread screen itself. */
  onOpen?(): void;
  onToggle(key: ReactionKey, on: boolean): void;
  busy?: boolean;
};

export function PostCard({ post, onOpen, onToggle, busy }: Props) {
  const major = post.kind === 'major_update';
  const replies = `${post.replyCount} ${post.replyCount === 1 ? 'reply' : 'replies'}`;
  return (
    <View style={[styles.card, major && styles.major]}>
      <Pressable
        accessibilityRole={onOpen ? 'button' : undefined}
        accessibilityLabel={onOpen ? `Post by ${post.authorName}: ${post.body}` : undefined}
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
        <Text style={styles.body}>{post.body}</Text>
      </Pressable>
      <ReactionBar reactions={post.reactions} disabled={busy} onToggle={onToggle} />
      {onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${replies}. Open thread`} onPress={onOpen} hitSlop={6}>
          <Text style={styles.replies}>{post.replyCount === 0 ? 'Reply' : replies}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, gap: 12, padding: 16 },
  major: { borderColor: colors.brand, borderWidth: 1.5 },
  main: { gap: 6 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  author: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  when: { color: colors.quiet, fontSize: 13 },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.wash, borderRadius: 8, color: colors.brand, fontSize: 12, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  replies: { color: colors.brand, fontSize: 15, fontWeight: '600' },
});
