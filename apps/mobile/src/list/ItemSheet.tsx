import type { Bubble, ListItem } from '@bubble/shared';
import { useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ratingLabel } from '@/feed/rules';
import { nameFont } from '@/looks/looks';
import { MediaGrid } from '@/media/MediaGrid';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { categoryLabel, starsLine } from './rules';

type Props = {
  item: ListItem | null;
  bubble: Bubble;
  userId: string;
  onClose(): void;
  /** Missing when there is nothing to compare it with. */
  onCompare?(item: ListItem): void;
  onMore(item: ListItem): void;
};

/** One thing on the List: what each person made of it, with their photos. */
export function ItemSheet({ item, bubble, userId, onClose, onCompare, onMore }: Props) {
  // iOS can't open a menu on top of a sheet that is closing, so it waits until this one is gone.
  const waiting = useRef<(() => void) | null>(null);
  const leave = (run: () => void) => {
    waiting.current = run;
    onClose();
  };
  const gone = () => {
    const run = waiting.current;
    waiting.current = null;
    run?.();
  };
  return (
    <Modal animationType="slide" onDismiss={gone} onRequestClose={onClose} presentationStyle="pageSheet" visible={item !== null}>
      {item ? (
        <View style={styles.page}>
          <View style={styles.bar}>
            <Pressable accessibilityRole="button" accessibilityLabel="More" hitSlop={10} onPress={() => leave(() => onMore(item))} style={styles.round}>
              <Icon name="ellipsis" size={16} color={colors.ink} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={styles.round}>
              <Icon name="xmark" size={16} color={colors.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.head}>
              <Text style={styles.quiet}>{item.rank === null ? categoryLabel(item.category) : `No. ${item.rank} in ${categoryLabel(item.category)}`}</Text>
              <Text accessibilityRole="header" style={[styles.title, nameFont(bubble.look.nameStyle, 34)]}>
                {item.title}
              </Text>
              {starsLine(item) ? <Text style={styles.stars}>{starsLine(item)}</Text> : null}
            </View>
            {item.takes.map((take) => (
              <View key={take.postId} style={styles.take}>
                <View style={styles.who}>
                  <Text style={styles.name}>{take.by.userId === userId ? 'You' : take.by.displayName}</Text>
                  {take.rating ? <Text style={styles.quiet}>{ratingLabel(take.rating)}</Text> : null}
                </View>
                {take.body ? <Text style={styles.words}>{take.body}</Text> : null}
                <MediaGrid attachments={take.attachments} />
              </View>
            ))}
            {onCompare ? <Button label={item.rank === null ? 'Rank it' : 'Compare it'} variant="soft" onPress={() => leave(() => onCompare(item))} /> : null}
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.canvas, flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16 },
  round: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  body: { gap: 22, padding: 20, paddingBottom: 48 },
  head: { gap: 4 },
  title: { color: colors.ink },
  stars: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  quiet: { color: colors.quiet, fontSize: 15 },
  take: { borderTopColor: colors.edge, borderTopWidth: StyleSheet.hairlineWidth, gap: 8, paddingTop: 16 },
  who: { alignItems: 'baseline', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  name: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  words: { color: colors.ink, fontSize: 17, lineHeight: 24 },
});
