import type { Post, ReactionKey } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { activityHeadline, clockTime, kindLabel, postSummary, REACTIONS, VERDICTS } from './rules';

type Props = {
  post: Post;
  mine: boolean;
  /** Opens the replies, and the full set of reactions. */
  onOpen(): void;
  onToggle(key: ReactionKey, on: boolean): void;
  busy?: boolean;
};

/** One post drawn as a chat message: yours on the right, everyone else's on the left under their name. */
export function ChatMessage({ post, mine, onOpen, onToggle, busy }: Props) {
  const major = post.kind === 'major_update';
  const headline = activityHeadline(post);
  const verdict = post.activity?.verdict ? VERDICTS.find((v) => v.key === post.activity?.verdict) : null;
  const reactions = REACTIONS.flatMap((r) => {
    const found = post.reactions.find((x) => x.reaction === r.key);
    return found && found.count > 0 ? [{ ...r, count: found.count, mine: found.mine }] : [];
  });
  const replies = `${post.replyCount} ${post.replyCount === 1 ? 'reply' : 'replies'}`;
  return (
    <View style={[styles.row, mine ? styles.mine : styles.theirs]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${mine ? 'You' : post.authorName}, ${clockTime(post.createdAt)}: ${postSummary(post)}. ${post.replyCount === 0 ? 'Reply' : `${replies}. Open replies`}`}
        onPress={onOpen}
        style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, major && styles.major]}>
        {!mine ? <Text style={styles.author}>{post.authorName}</Text> : null}
        {major ? <Text style={styles.badge}>{kindLabel(post.kind)}</Text> : null}
        {headline ? <Text style={styles.headline}>{headline}</Text> : null}
        {verdict ? (
          <Text style={styles.verdict}>
            {verdict.mark} {verdict.label}
          </Text>
        ) : null}
        {post.attachments.length > 0 ? <MediaGrid attachments={post.attachments} /> : null}
        {post.body ? <Text style={styles.body}>{post.body}</Text> : null}
        <Text style={styles.when}>
          {post.editedAt ? 'Edited · ' : ''}
          {clockTime(post.createdAt)}
        </Text>
      </Pressable>
      {reactions.length > 0 || post.replyCount > 0 ? (
        <View style={styles.meta}>
          {reactions.map((r) => (
            <Pressable
              key={r.key}
              accessibilityRole="button"
              accessibilityLabel={`${r.label}, ${r.count}${r.mine ? ', you reacted' : ''}`}
              accessibilityState={{ selected: r.mine, disabled: !!busy }}
              disabled={busy}
              hitSlop={4}
              onPress={() => onToggle(r.key, !r.mine)}
              style={[styles.chip, r.mine && styles.chipMine]}>
              <Text style={styles.emoji}>{r.emoji}</Text>
              <Text style={[styles.count, r.mine && styles.countMine]}>{r.count}</Text>
            </Pressable>
          ))}
          {post.replyCount > 0 ? <Text style={styles.replies}>{replies}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 4, maxWidth: '85%' },
  mine: { alignItems: 'flex-end', alignSelf: 'flex-end' },
  theirs: { alignItems: 'flex-start', alignSelf: 'flex-start' },
  bubble: { borderRadius: 18, gap: 6, paddingHorizontal: 14, paddingVertical: 9 },
  bubbleMine: { backgroundColor: colors.wash, borderTopRightRadius: 6 },
  bubbleTheirs: { backgroundColor: '#fff', borderColor: colors.edge, borderTopLeftRadius: 6, borderWidth: 1 },
  major: { borderColor: colors.ink, borderWidth: 1.5 },
  author: { color: colors.quiet, fontSize: 13, fontWeight: '700' },
  badge: { alignSelf: 'flex-start', color: colors.ink, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase' },
  headline: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  verdict: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  body: { color: colors.ink, fontSize: 17, lineHeight: 23 },
  when: { alignSelf: 'flex-end', color: colors.quiet, fontSize: 11 },
  meta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4 },
  chip: {
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: colors.edge,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    minHeight: 26,
    paddingHorizontal: 8,
  },
  chipMine: { backgroundColor: colors.wash, borderColor: colors.ink },
  emoji: { fontSize: 13 },
  count: { color: colors.quiet, fontSize: 12, fontWeight: '600' },
  countMine: { color: colors.ink },
  replies: { color: colors.ink, fontSize: 13, fontWeight: '600' },
});
