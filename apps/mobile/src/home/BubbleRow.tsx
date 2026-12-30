import type { Bubble, BubbleActivity } from '@bubble/shared';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { newsCount } from '@/bubbles/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { Drift } from '@/looks/Drift';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useLines } from '@/ui/useLines';
import { newTag } from './newTag';
import { initialOf } from './initialOf';

type Props = { bubbles: Bubble[]; activity: Map<string, BubbleActivity>; pinnedIds: string[]; onOpen(id: string): void; onHold(id: string): void | Promise<void> };

const SIZE = 92;

/** Your bubbles in one row, scrolling sideways when there are more than fit. A tag counts what is new, and holding one offers to pin, mute or leave it. */
export function BubbleRow({ bubbles, activity, pinnedIds, onOpen, onHold }: Props) {
  const lines = useLines();
  return (
    <ScrollView
      accessibilityLabel="Your bubbles"
      contentContainerStyle={styles.row}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.strip}>
      {bubbles.map((bubble, i) => {
        const count = newsCount(activity.get(bubble.id));
        const tag = newTag(count);
        const pinned = pinnedIds.includes(bubble.id);
        return (
          <Drift key={bubble.id} turn={i % 6} style={styles.spot}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={count > 0 ? `Open ${bubble.name}, ${count} new` : `Open ${bubble.name}`}
              accessibilityHint="Hold for more options"
              accessibilityState={{ selected: pinned }}
              accessibilityActions={[{ name: 'longpress', label: 'Pin, mute or leave' }]}
              onAccessibilityAction={() => onHold(bubble.id)}
              onLongPress={() => onHold(bubble.id)}
              onPress={() => onOpen(bubble.id)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
              <AnyBubble bubble={bubble} size={SIZE} initial={initialOf(bubble.name)} />
              {tag ? (
                <View accessible={false} style={[styles.tag, lines.cutout]} testID="news">
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              ) : null}
              {pinned ? (
                <View style={styles.pin}>
                  <Icon name="pin.fill" size={11} color={colors.ink} />
                </View>
              ) : null}
              <View style={styles.label}>
                <Text numberOfLines={2} style={[styles.name, nameFont(bubble.look.nameStyle, 14), styles.tight]}>
                  {bubble.name}
                </Text>
              </View>
            </Pressable>
          </Drift>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, overflow: 'visible' },
  row: { gap: 6, paddingHorizontal: 10 },
  spot: { width: SIZE + 16 },
  item: { alignItems: 'center', gap: 5 },
  pin: { alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, height: 24, justifyContent: 'center', left: 8, position: 'absolute', top: 0, width: 24 },
  pressed: { opacity: 0.6 },
  tag: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 11, borderWidth: 2.5, height: 22, justifyContent: 'center', minWidth: 22, paddingHorizontal: 4, position: 'absolute', right: 2, top: 0 },
  tagText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  label: { alignItems: 'center', flexDirection: 'row', gap: 3, paddingHorizontal: 4 },
  name: { color: colors.ink, flexShrink: 1, textAlign: 'center' },
  tight: { letterSpacing: 0, lineHeight: 17 },
});
