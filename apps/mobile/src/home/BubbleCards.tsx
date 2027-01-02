import type { Bubble, BubbleActivity } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { Glass } from '@/front/Glass';
import { newsCount } from '@/bubbles/rules';
import { nameFont, themeOf } from '@/looks/looks';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { memberLine } from './rules';
import { newTag } from './newTag';

type Props = {
  bubbles: Bubble[];
  activity: Map<string, BubbleActivity>;
  pinnedIds: string[];
  onOpen(id: string): void;
  onHold(id: string): void | Promise<void>;
  onPin(id: string, pin: boolean): void;
};

/**
 * Your bubbles, one pane of liquid glass each. The bubble's own colors glow through the glass and its bubble sits on the left,
 * with its photo inside if it has one; then the name, who is in it, what is new, and a pin. The order is the caller's, pinned first.
 */
export function BubbleCards({ bubbles, activity, pinnedIds, onOpen, onHold, onPin }: Props) {
  const dark = useColorScheme() === 'dark';
  return (
    <View accessibilityLabel="Your bubbles" style={styles.list}>
      {bubbles.map((bubble) => {
        const count = newsCount(activity.get(bubble.id), !!bubble.merge);
        const tag = newTag(count);
        const pinned = pinnedIds.includes(bubble.id);
        const theme = themeOf(bubble.id, bubble.look);
        return (
          <View key={bubble.id} style={styles.card}>
            <LinearGradient colors={[`${theme.a}${dark ? '66' : '8c'}`, `${theme.b}${dark ? '40' : '59'}`]} end={{ x: 1, y: 1 }} pointerEvents="none" start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
            <Glass style={styles.glass}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={count > 0 ? `Open ${bubble.name}, ${count} new` : `Open ${bubble.name}`}
                accessibilityHint="Hold for more options"
                accessibilityActions={[{ name: 'longpress', label: 'Mute or leave' }]}
                onAccessibilityAction={() => onHold(bubble.id)}
                onLongPress={() => onHold(bubble.id)}
                onPress={() => onOpen(bubble.id)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <SoapBubble bubble={bubble} size={56} />
                <View style={styles.words}>
                  <Text numberOfLines={1} style={[styles.name, nameFont(bubble.look.nameStyle, 19)]}>
                    {bubble.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.members}>
                    {memberLine(bubble.members.length)}
                  </Text>
                </View>
                {tag ? (
                  <View accessible={false} style={styles.badge} testID="news">
                    <Text style={styles.badgeText}>{tag}</Text>
                  </View>
                ) : null}
                <View style={styles.pinSpot} />
              </Pressable>
            </Glass>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pinned ? `Unpin ${bubble.name}` : `Pin ${bubble.name}`}
              accessibilityState={{ selected: pinned }}
              hitSlop={6}
              onPress={() => onPin(bubble.id, !pinned)}
              style={[styles.pin, pinned && styles.pinned]}>
              <Icon name={pinned ? 'pin.fill' : 'pin'} size={16} color={pinned ? colors.onBrand : colors.quiet} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10, paddingHorizontal: 16 },
  card: { backgroundColor: colors.wash, borderRadius: 32, overflow: 'hidden' },
  glass: { borderRadius: 32 },
  pressed: { opacity: 0.8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 80, paddingHorizontal: 12, paddingVertical: 10 },
  words: { flex: 1, gap: 1 },
  name: { color: colors.ink },
  members: { color: colors.quiet, fontSize: 14, fontWeight: '500' },
  badge: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 14, height: 28, justifyContent: 'center', minWidth: 28, paddingHorizontal: 8 },
  badgeText: { color: colors.onBrand, fontSize: 14, fontWeight: '700' },
  pinSpot: { width: 34 },
  pin: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', position: 'absolute', right: 14, top: 23, width: 34 },
  pinned: { backgroundColor: colors.brand },
});
