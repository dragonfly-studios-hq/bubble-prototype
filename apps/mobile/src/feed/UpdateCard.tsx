import type { Post } from '@bubble/shared';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isVideoFile } from '@/media/rules';
import { useSignedUrls } from '@/media/useSignedUrls';
import { colors } from '@/theme';
import { Headline } from './Headline';
import { clockTime, postSummary, ratingLabel, starsOf } from './rules';

type Activity = NonNullable<Post['activity']>;

// A label for posts made before labels existed, or whose author took it off.
const PLAIN = '✨';

/** The first photo, as a picture to look at: tapping it opens the post like the rest of the card. */
function Preview({ attachment }: { attachment: Post['attachments'][number] }) {
  const { urls } = useSignedUrls([attachment.path]);
  const url = urls[attachment.path];
  return (
    <View style={styles.photo}>
      {url && !isVideoFile(attachment) ? (
        <Image accessibilityIgnoresInvertColors cachePolicy="disk" contentFit="cover" source={{ uri: url, cacheKey: attachment.path }} style={StyleSheet.absoluteFill} />
      ) : null}
      {isVideoFile(attachment) ? <Text style={styles.play}>▶</Text> : null}
    </View>
  );
}

/**
 * A life update in the chat: its label as a big tile, the title as the headline, and a single line of detail. The rest
 * (all photos, the full text, replies) is behind "See details".
 */
export function UpdateCard({ post, activity, mine, onOpen }: { post: Post; activity: Activity; mine: boolean; onOpen(): void }) {
  const rating = activity.rating ?? null;
  const first = post.attachments[0];
  const more = post.attachments.length - 1;
  const replies = post.replyCount === 0 ? null : `${post.replyCount} ${post.replyCount === 1 ? 'reply' : 'replies'}`;
  const author = mine ? 'You' : post.authorName;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${author}, ${clockTime(post.createdAt)}: ${postSummary(post)}. ${replies ? `${replies}. ` : ''}See details`}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.top}>
        <View style={styles.tile}>
          <Text accessibilityElementsHidden style={styles.tileIcon}>
            {activity.emoji ?? PLAIN}
          </Text>
        </View>
        <View style={styles.titleBlock}>
          <Headline activity={{ ...activity, emoji: null }} style={styles.headline} />
          <Text style={styles.byline}>
            {author} · {clockTime(post.createdAt)}
            {post.editedAt ? ' · Edited' : ''}
          </Text>
        </View>
      </View>
      {rating ? (
        <Text style={styles.verdict}>
          {starsOf(rating)} {ratingLabel(rating)}
        </Text>
      ) : null}
      {first ? <Preview attachment={first} /> : null}
      {post.body ? (
        <Text numberOfLines={2} style={styles.body}>
          {post.body}
        </Text>
      ) : null}
      <View style={styles.footer}>
        <Text style={styles.more}>See details</Text>
        {more > 0 ? <Text style={styles.aside}>+{more} more {more === 1 ? 'photo' : 'photos'}</Text> : null}
        {replies ? <Text style={styles.aside}>{replies}</Text> : null}
        <Text accessibilityElementsHidden style={styles.chevron}>
          ›
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.wash,
    borderColor: colors.edge,
    borderRadius: 24,
    borderWidth: 1,
    elevation: 3,
    gap: 12,
    padding: 16,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },
  pressed: { opacity: 0.9 },
  top: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  tile: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, height: 60, justifyContent: 'center', width: 60 },
  tileIcon: { fontSize: 32 },
  titleBlock: { flex: 1, gap: 3 },
  headline: { color: colors.ink, fontSize: 20, fontWeight: '800', lineHeight: 25 },
  byline: { color: colors.quiet, fontSize: 13, fontWeight: '600' },
  verdict: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  photo: { alignItems: 'center', aspectRatio: 16 / 9, backgroundColor: '#e9defa', borderRadius: 16, justifyContent: 'center', overflow: 'hidden', width: '100%' },
  play: { color: colors.ink, fontSize: 28 },
  body: { color: colors.ink, fontSize: 16, lineHeight: 22 },
  footer: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  more: { color: colors.brand, fontSize: 15, fontWeight: '800' },
  aside: { color: colors.quiet, flex: 1, fontSize: 13, fontWeight: '600' },
  chevron: { color: colors.quiet, fontSize: 26, lineHeight: 28, marginLeft: 'auto' },
});
