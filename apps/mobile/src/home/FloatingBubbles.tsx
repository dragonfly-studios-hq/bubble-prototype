import type { Bubble, BubbleActivity } from '@bubble/shared';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { newsCount } from '@/bubbles/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { Drift } from '@/looks/Drift';
import { nameFont } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { floatSpots } from './spots';

type Props = { bubbles: Bubble[]; activity: Map<string, BubbleActivity>; pinnedIds: string[]; onOpen(id: string): void; onHold(id: string): void; onCreate(): void };

/** Your bubbles, floating. Up to six fill the space; with more, the rest drift in from the side. A dot says something is new, and holding one pins it to the front. */
export function FloatingBubbles({ bubbles, activity, pinnedIds, onOpen, onHold, onCreate }: Props) {
  const { width } = useWindowDimensions();
  // Room for one more while there is some; after that, the plus at the top does it.
  const blank = bubbles.length < 6;
  const field = floatSpots(bubbles.length + (blank ? 1 : 0), width);
  const last = field.spots.at(-1)!;
  return (
    <ScrollView
      accessibilityLabel="Your bubbles"
      contentContainerStyle={{ height: field.height, width: field.width }}
      horizontal
      scrollEnabled={field.width > width}
      showsHorizontalScrollIndicator={false}
      style={styles.strip}>
      {bubbles.map((bubble, i) => {
        const count = newsCount(activity.get(bubble.id));
        const pinned = pinnedIds.includes(bubble.id);
        const { x, top, size } = field.spots[i]!;
        return (
          <Drift key={bubble.id} turn={i % 6} style={[styles.spot, { left: x - field.room / 2, top, width: field.room }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={count > 0 ? `Open ${bubble.name}, ${count} new` : `Open ${bubble.name}`}
              accessibilityHint="Hold to pin or unpin"
              accessibilityState={{ selected: pinned }}
              accessibilityActions={[{ name: 'longpress', label: pinned ? 'Unpin' : 'Pin to the front' }]}
              onAccessibilityAction={() => onHold(bubble.id)}
              onLongPress={() => onHold(bubble.id)}
              onPress={() => onOpen(bubble.id)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
              <AnyBubble bubble={bubble} size={size} news={count > 0} />
              <View style={styles.label}>
                {pinned ? <Icon name="pin.fill" size={10} color={colors.quiet} /> : null}
                <Text numberOfLines={2} style={[styles.name, nameFont(bubble.look.nameStyle, 14), styles.tight]}>
                  {bubble.name}
                </Text>
              </View>
            </Pressable>
          </Drift>
        );
      })}
      {blank ? (
        <View style={[styles.spot, { left: last.x - field.room / 2, top: last.top, width: field.room }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Create a bubble" onPress={onCreate} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <View style={[styles.add, { height: last.size * 0.8, width: last.size * 0.8 }]}>
              <Icon name="plus" size={20} color={colors.quiet} />
            </View>
            <Text style={styles.new}>New</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, overflow: 'visible' },
  spot: { position: 'absolute' },
  item: { alignItems: 'center', gap: 5 },
  pressed: { opacity: 0.6 },
  label: { alignItems: 'center', flexDirection: 'row', gap: 3, paddingHorizontal: 4 },
  name: { color: colors.ink, flexShrink: 1, textAlign: 'center' },
  tight: { letterSpacing: 0, lineHeight: 17 },
  add: { alignItems: 'center', borderColor: colors.line, borderRadius: 80, borderWidth: 1, justifyContent: 'center' },
  new: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
});
