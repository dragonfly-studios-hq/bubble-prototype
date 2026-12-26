import type { ReactionKey, Reply } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { ReactionBar } from './ReactionBar';
import { formatWhen } from './rules';

type Props = {
  reply: Reply;
  nested: boolean;
  canDelete: boolean;
  /** Omit on answers: threads are two levels deep. */
  onReply?(): void;
  /** Starts a private message to the author about this reply. Omit on your own replies. */
  onReplyPrivately?(): void;
  /** Opens the report form. Omit on your own replies. */
  onReport?(): void;
  onDelete(): void;
  onToggle(key: ReactionKey, on: boolean): void;
  busy?: boolean;
};

export function ReplyRow({ reply, nested, canDelete, onReply, onReplyPrivately, onReport, onDelete, onToggle, busy }: Props) {
  return (
    <View style={[styles.row, nested && styles.nested]}>
      <View style={styles.head}>
        <Text style={styles.author}>{reply.authorName}</Text>
        <Text style={styles.when}>{formatWhen(reply.createdAt)}</Text>
      </View>
      <Text style={styles.body}>{reply.body}</Text>
      <ReactionBar reactions={reply.reactions} disabled={busy} onToggle={onToggle} />
      <View style={styles.actions}>
        {onReply ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${reply.authorName}`} hitSlop={6} onPress={onReply}>
            <Text style={styles.link}>Reply</Text>
          </Pressable>
        ) : null}
        {onReplyPrivately ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Reply privately to ${reply.authorName}`} hitSlop={6} onPress={onReplyPrivately}>
            <Text style={styles.link}>Reply privately</Text>
          </Pressable>
        ) : null}
        {onReport ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Report reply by ${reply.authorName}`} hitSlop={6} onPress={onReport}>
            <Text style={styles.quiet}>Report</Text>
          </Pressable>
        ) : null}
        {canDelete ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Delete reply by ${reply.authorName}`} hitSlop={6} onPress={onDelete}>
            <Text style={styles.danger}>Delete</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 14, borderWidth: 1, gap: 8, padding: 14 },
  nested: { marginLeft: 24 },
  head: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  author: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  when: { color: colors.quiet, fontSize: 13 },
  body: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 20 },
  link: { color: colors.brand, fontSize: 14, fontWeight: '600' },
  quiet: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
  danger: { color: colors.danger, fontSize: 14, fontWeight: '600' },
});
