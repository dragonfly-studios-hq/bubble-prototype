import type { Bubble, BubbleActivity } from '@bubble/shared';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { newsCount } from '@/bubbles/rules';
import { AnyBubble } from '@/looks/AnyBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

type Props = { bubbles: Bubble[]; activity: Map<string, BubbleActivity>; pinnedIds: string[]; onOpen(id: string): void; onHold(id: string): void; onCreate(): void };

/** Your bubbles in one line that scrolls sideways. A dot says something is new, and holding one pins it to the front. */
export function BubbleRow({ bubbles, activity, pinnedIds, onOpen, onHold, onCreate }: Props) {
  return (
    <ScrollView accessibilityLabel="Your bubbles" contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.strip}>
      {bubbles.map((bubble) => {
        const count = newsCount(activity.get(bubble.id));
        const pinned = pinnedIds.includes(bubble.id);
        return (
          <Pressable
            key={bubble.id}
            accessibilityRole="button"
            accessibilityLabel={count > 0 ? `Open ${bubble.name}, ${count} new` : `Open ${bubble.name}`}
            accessibilityHint="Hold to pin or unpin"
            accessibilityState={{ selected: pinned }}
            accessibilityActions={[{ name: 'longpress', label: pinned ? 'Unpin' : 'Pin to the front' }]}
            onAccessibilityAction={() => onHold(bubble.id)}
            onLongPress={() => onHold(bubble.id)}
            onPress={() => onOpen(bubble.id)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <AnyBubble bubble={bubble} news={count > 0} />
            <View style={styles.label}>
              {pinned ? <Icon name="pin.fill" size={9} color={colors.quiet} /> : null}
              <Text numberOfLines={2} style={[styles.name, count > 0 && styles.fresh]}>
                {bubble.name}
              </Text>
            </View>
          </Pressable>
        );
      })}
      <Pressable accessibilityRole="button" accessibilityLabel="Create a bubble" onPress={onCreate} style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
        <View style={styles.add}>
          <Icon name="plus" size={18} color={colors.quiet} />
        </View>
        <Text style={styles.name}>New</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  row: { alignItems: 'flex-start', gap: 10, paddingHorizontal: 16 },
  item: { alignItems: 'center', gap: 6, width: 68 },
  pressed: { opacity: 0.6 },
  label: { alignItems: 'center', flexDirection: 'row', gap: 3, maxWidth: 68 },
  name: { color: colors.quiet, flexShrink: 1, fontSize: 12, fontWeight: '500', lineHeight: 15, textAlign: 'center' },
  fresh: { color: colors.ink, fontWeight: '600' },
  add: { alignItems: 'center', borderColor: colors.edge, borderRadius: 27, borderWidth: 1.5, height: 54, justifyContent: 'center', width: 54 },
});
