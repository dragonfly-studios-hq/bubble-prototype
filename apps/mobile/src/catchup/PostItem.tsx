import type { CatchUpPost, ReactionKey } from '@bubble/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ReactionBar } from '@/feed/ReactionBar';
import { activityHeadline, kindLabel, postSummary, VERDICTS } from '@/feed/rules';
import { api } from '@/lib/supabase';
import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { FeedCard } from './FeedCard';
import { ReplyBox } from './ReplyBox';
import { replyingIn } from './rules';

type Props = {
  item: CatchUpPost;
  working: boolean;
  onReact(postId: string, key: ReactionKey, on: boolean): void;
  onReplied(postId: string): void;
};

/**
 * A post. When the same post went to several bubbles you are in, it is one card and a chip picks which bubble's
 * copy your reactions and replies go to; the first copy is picked to start.
 */
export function PostItem({ item, working, onReact, onReplied }: Props) {
  const router = useRouter();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [replying, setReplying] = useState(false);
  const copy = item.copies.find((c) => c.post.id === pickedId) ?? item.copies[0];
  if (!copy) return null;
  const { post, bubble } = copy;
  const major = post.kind === 'major_update';
  const headline = activityHeadline(post);
  const verdict = post.activity?.verdict ? VERDICTS.find((v) => v.key === post.activity?.verdict) : null;
  const replies = `${post.replyCount} ${post.replyCount === 1 ? 'reply' : 'replies'}`;
  const open = () => router.push({ pathname: '/post/[postId]', params: { postId: post.id } });

  return (
    <FeedCard item={item}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Post by ${post.authorName}: ${postSummary(post)}`}
        onPress={open}
        style={styles.main}>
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

      {item.copies.length > 1 ? (
        <View style={styles.chips}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${replyingIn(bubble.name)}. Change bubble`}
            accessibilityState={{ expanded: choosing }}
            onPress={() => setChoosing((v) => !v)}
            style={[styles.chip, styles.picked]}>
            <Text style={styles.pickedLabel}>
              {replyingIn(bubble.name)} {choosing ? '▴' : '▾'}
            </Text>
          </Pressable>
          {choosing
            ? item.copies
                .filter((c) => c.post.id !== post.id)
                .map((c) => (
                  <Pressable
                    key={c.post.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Use ${c.bubble.name}`}
                    onPress={() => {
                      setPickedId(c.post.id);
                      setChoosing(false);
                    }}
                    style={styles.chip}>
                    <Text style={styles.chipLabel}>{c.bubble.name}</Text>
                  </Pressable>
                ))
            : null}
        </View>
      ) : null}

      <ReactionBar reactions={post.reactions} disabled={working} onToggle={(key, on) => onReact(post.id, key, on)} />
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Reply to ${post.authorName}`}
          accessibilityState={{ expanded: replying }}
          hitSlop={6}
          onPress={() => setReplying((v) => !v)}>
          <Text style={styles.action}>Reply</Text>
        </Pressable>
        {post.replyCount > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${replies}. Open`} hitSlop={6} onPress={open}>
            <Text style={styles.quiet}>{replies}</Text>
          </Pressable>
        ) : null}
      </View>
      {replying ? (
        <ReplyBox
          inputLabel={`Write a reply to ${post.authorName}`}
          sendLabel={`Send reply to ${post.authorName}`}
          placeholder={`Reply in ${bubble.name}`}
          onSend={async (body, requestId) => {
            await api.addReply({ postId: post.id, parentId: null, body, requestId });
          }}
          onSent={() => {
            setReplying(false);
            onReplied(post.id);
          }}
        />
      ) : null}
    </FeedCard>
  );
}

const styles = StyleSheet.create({
  main: { gap: 6 },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.wash, borderRadius: 8, color: colors.brand, fontSize: 12, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  headline: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  verdict: { alignSelf: 'flex-start', backgroundColor: colors.wash, borderRadius: 8, color: colors.brand, fontSize: 14, fontWeight: '700', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3 },
  body: { color: colors.ink, fontSize: 17, lineHeight: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 16, borderWidth: 1, justifyContent: 'center', minHeight: 32, paddingHorizontal: 12 },
  picked: { backgroundColor: colors.wash, borderColor: 'transparent' },
  pickedLabel: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  chipLabel: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  actions: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  action: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  quiet: { color: colors.quiet, fontSize: 15, fontWeight: '600' },
});
