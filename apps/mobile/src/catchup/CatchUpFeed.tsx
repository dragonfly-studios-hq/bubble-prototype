import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { DmItem } from './DmItem';
import { EventItem } from './EventItem';
import { PostItem } from './PostItem';
import type { useCatchUp } from './useCatchUp';

export const FEED_PAGE = 20;

/**
 * Home's feed: one continuous stream of everything that happened across your bubbles and conversations, newest first,
 * edge to edge and divided by hairlines rather than boxed into cards. It loads more as the page is scrolled and ends by
 * saying so.
 */
export function CatchUpFeed({ catchUp }: { catchUp: ReturnType<typeof useCatchUp> }) {
  const { items, status, working, problem, loadingMore, hasMore } = catchUp;
  const renderItem = (item: (typeof items)[number]) => {
    const key = `${item.kind}-${item.id}`;
    if (item.kind === 'post') {
      return <PostItem key={key} item={item} working={item.copies.some((c) => c.post.id === working)} onReact={(postId, k, on) => void catchUp.react({ postId }, k, on)} onReplied={catchUp.countReply} />;
    }
    if (item.kind === 'event') return <EventItem key={key} item={item} working={working === item.event.id} onRespond={(event, response) => void catchUp.respond(event, response)} />;
    return <DmItem key={key} item={item} working={working === item.message.id} onReact={(messageId, k, on) => void catchUp.react({ messageId }, k, on)} />;
  };
  return (
    <View style={styles.feed}>
      <Text accessibilityRole="header" style={styles.title}>
        Catch up
      </Text>
      {status === 'loading' && items.length === 0 ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : null}
      {status === 'error' && items.length === 0 ? (
        <View style={styles.pad}>
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
          <Button label="Try again" variant="quiet" onPress={() => void catchUp.refresh()} />
        </View>
      ) : null}
      {status === 'ready' && items.length === 0 ? <Text style={styles.empty}>Posts, plans and messages will show up here.</Text> : null}
      {items.length > 0 ? <View style={styles.stream}>{items.map(renderItem)}</View> : null}
      {loadingMore ? <ActivityIndicator color={colors.brand} style={styles.spinner} /> : null}
      {items.length > 0 && !hasMore ? <Text style={styles.end}>You’re all caught up</Text> : null}
      {problem && items.length > 0 ? (
        <Text accessibilityRole="alert" style={[styles.error, styles.pad]}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  feed: { paddingTop: 28 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '800', paddingBottom: 12, paddingHorizontal: 16 },
  stream: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth },
  pad: { paddingHorizontal: 16 },
  spinner: { paddingVertical: 16 },
  empty: { color: colors.quiet, fontSize: 16, paddingHorizontal: 16 },
  end: { color: colors.quiet, fontSize: 15, fontWeight: '600', paddingVertical: 20, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 15 },
});
