import type { ChatUpdate } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { activityText, ratingLabel } from '@/feed/rules';
import type { Theme } from '@/looks/looks';
import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { ThreadChip } from '@/chat/ThreadChip';
import { kindOf } from './kinds';

type Props = {
  update: ChatUpdate;
  /** Whose it is, for screen readers. */
  name: string;
  theme: Theme;
  onHold(): void;
  /** Opens the thread; left out inside one. */
  onThread?(): void;
  /** How many replies the thread has. */
  replies?: number;
};

/** Something a person did, as a card in the chat: a small icon, what it was, a few words, a photo and how much they'd recommend it. */
export function UpdateCard({ update, name, theme, onHold, onThread, replies = 0 }: Props) {
  const kind = kindOf(update.type);
  const { rating } = update;
  const label = [`${name}: ${activityText(update)}`, update.body, rating ? ratingLabel(rating) : ''].filter(Boolean).join('. ');
  return (
    <View style={styles.card}>
      <MediaGrid attachments={update.attachments} onHold={onHold} />
      <Pressable
        accessibilityRole="button"
        accessibilityActions={[{ name: 'menu', label: 'React, answer or more' }]}
        accessibilityHint="Press and hold for more"
        accessibilityLabel={label}
        delayLongPress={280}
        onAccessibilityAction={onHold}
        onLongPress={onHold}
        style={({ pressed }) => [styles.words, pressed && styles.pressed]}>
        <View style={styles.kind}>
          <Icon name={kind.icon} size={14} color={colors.quiet} />
          <Text style={styles.verb}>{kind.verb}</Text>
        </View>
        <Text style={styles.title}>{update.title}</Text>
        {update.body ? <Text style={styles.body}>{update.body}</Text> : null}
        {rating ? (
          <View style={styles.rating}>
            <View style={styles.track}>
              <View style={[styles.fill, { backgroundColor: theme.mine, width: `${rating * 20}%` }]} />
            </View>
            <Text style={styles.verb}>{ratingLabel(rating)}</Text>
          </View>
        ) : null}
      </Pressable>
      {onThread ? (
        <View style={styles.chip}>
          <ThreadChip count={replies} onPress={onThread} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', padding: 8 },
  words: { gap: 3, paddingHorizontal: 8, paddingVertical: 6 },
  pressed: { opacity: 0.7 },
  kind: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  verb: { color: colors.quiet, fontSize: 13, fontWeight: '500' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, lineHeight: 25 },
  body: { color: colors.ink, fontSize: 16, lineHeight: 21 },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 10, paddingTop: 6 },
  track: { backgroundColor: colors.wash, borderRadius: 2, flex: 1, height: 4, overflow: 'hidden' },
  fill: { borderRadius: 2, height: 4 },
  chip: { paddingHorizontal: 4 },
});
