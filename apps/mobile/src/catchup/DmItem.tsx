import type { CatchUpDm, ReactionKey } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ReactionBar } from '@/feed/ReactionBar';
import { api } from '@/lib/supabase';
import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { FeedCard } from './FeedCard';
import { ReplyBox } from './ReplyBox';

type Props = { item: CatchUpDm; working: boolean; onReact(messageId: string, key: ReactionKey, on: boolean): void };

/** The latest private message from someone. Reacting or replying here goes to that conversation. */
export function DmItem({ item, working, onReact }: Props) {
  const router = useRouter();
  const [replying, setReplying] = useState(false);
  const [sent, setSent] = useState(false);
  const { message, author } = item;
  const open = () => router.push({ pathname: '/messages/[userId]', params: { userId: author.userId } });
  return (
    <FeedCard item={item}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Message from ${author.displayName}: ${message.body}`} onPress={open} style={styles.main}>
        {message.body ? <Text style={styles.body}>{message.body}</Text> : null}
      </Pressable>
      <MediaGrid attachments={message.attachments} />
      <ReactionBar reactions={message.reactions} disabled={working} onToggle={(key, on) => onReact(message.id, key, on)} />
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reply to ${author.displayName}`}
          accessibilityState={{ expanded: replying }}
          hitSlop={6}
          onPress={() => setReplying((v) => !v)}>
          <Text style={styles.action}>Reply</Text>
        </Pressable>
        {sent ? <Text style={styles.quiet}>Sent</Text> : null}
      </View>
      {replying ? (
        <ReplyBox
          inputLabel={`Write a message to ${author.displayName}`}
          sendLabel={`Send message to ${author.displayName}`}
          placeholder="Write a message"
          onSend={async (body, requestId) => {
            await api.sendDm({ recipientId: author.userId, body, requestId });
          }}
          onSent={() => {
            setReplying(false);
            setSent(true);
          }}
        />
      ) : null}
    </FeedCard>
  );
}

const styles = StyleSheet.create({
  main: { gap: 6 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  actions: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  action: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  quiet: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
});
