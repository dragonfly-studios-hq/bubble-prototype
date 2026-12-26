import type { Bubble, BubbleActivity } from '@bubble/shared';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { newsCount } from '@/bubbles/rules';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

type Props = { bubbles: Bubble[]; activity: Map<string, BubbleActivity>; onOpen(id: string): void; onCreate(): void };

/** Your bubbles in one line that scrolls sideways. A dot says something is new. */
export function BubbleRow({ bubbles, activity, onOpen, onCreate }: Props) {
  return (
    <ScrollView accessibilityLabel="Your bubbles" contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.strip}>
      {bubbles.map((bubble) => {
        const count = newsCount(activity.get(bubble.id));
        return (
          <Pressable
            key={bubble.id}
            accessibilityRole="button"
            accessibilityLabel={count > 0 ? `Open ${bubble.name}, ${count} new` : `Open ${bubble.name}`}
            onPress={() => onOpen(bubble.id)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            <SoapBubble bubble={bubble} news={count > 0} />
            <Text numberOfLines={1} style={[styles.name, count > 0 && styles.fresh]}>
              {bubble.name}
            </Text>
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
  row: { gap: 10, paddingHorizontal: 16 },
  item: { alignItems: 'center', gap: 6, width: 68 },
  pressed: { opacity: 0.6 },
  name: { color: colors.quiet, fontSize: 12, fontWeight: '500', maxWidth: 68 },
  fresh: { color: colors.ink, fontWeight: '600' },
  add: { alignItems: 'center', borderColor: colors.edge, borderRadius: 27, borderWidth: 1.5, height: 54, justifyContent: 'center', width: 54 },
});
