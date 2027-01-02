import type { Bubble, BubbleActivity } from '@bubble/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/front/Glass';
import { newsCount } from '@/bubbles/rules';
import { CoverArt } from '@/looks/CoverArt';
import { nameFont } from '@/looks/looks';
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

/** Your bubbles as cover photos under a pane of glass: the name and who is in it, a pin, and what is new. The order is the caller's, pinned first. */
export function BubbleCards({ bubbles, activity, pinnedIds, onOpen, onHold, onPin }: Props) {
  return (
    <View accessibilityLabel="Your bubbles" style={styles.list}>
      {bubbles.map((bubble) => {
        const count = newsCount(activity.get(bubble.id), !!bubble.merge);
        const tag = newTag(count);
        const pinned = pinnedIds.includes(bubble.id);
        return (
          <View key={bubble.id} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={count > 0 ? `Open ${bubble.name}, ${count} new` : `Open ${bubble.name}`}
              accessibilityHint="Hold for more options"
              accessibilityActions={[{ name: 'longpress', label: 'Mute or leave' }]}
              onAccessibilityAction={() => onHold(bubble.id)}
              onLongPress={() => onHold(bubble.id)}
              onPress={() => onOpen(bubble.id)}
              style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.pressed]}>
              <CoverArt bubble={bubble} />
              <LinearGradient colors={['rgba(14,11,17,0)', 'rgba(14,11,17,0.28)']} pointerEvents="none" style={styles.shade} />
              <View pointerEvents="none" style={styles.foot}>
                <Glass style={styles.pane}>
                  <View style={styles.paneRow}>
                    <View style={styles.words}>
                      <Text numberOfLines={1} style={[styles.name, nameFont(bubble.look.nameStyle, 20)]}>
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
                  </View>
                </Glass>
              </View>
            </Pressable>
            <View style={styles.pinSpot}>
              <Glass press style={styles.pin}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={pinned ? `Unpin ${bubble.name}` : `Pin ${bubble.name}`}
                  accessibilityState={{ selected: pinned }}
                  hitSlop={6}
                  onPress={() => onPin(bubble.id, !pinned)}
                  style={styles.pinPress}>
                  <Icon name={pinned ? 'pin.fill' : 'pin'} size={17} color={colors.ink} />
                </Pressable>
              </Glass>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, paddingHorizontal: 16 },
  card: { backgroundColor: colors.wash, borderRadius: 32, height: 164, overflow: 'hidden' },
  pressed: { opacity: 0.85 },
  shade: { bottom: 0, height: 110, left: 0, position: 'absolute', right: 0 },
  foot: { bottom: 10, left: 10, position: 'absolute', right: 10 },
  pane: { borderRadius: 24, overflow: 'hidden' },
  paneRow: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 60, paddingHorizontal: 18, paddingVertical: 10 },
  words: { flex: 1, gap: 1 },
  name: { color: colors.ink },
  members: { color: colors.quiet, fontSize: 14, fontWeight: '500' },
  badge: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 15, height: 30, justifyContent: 'center', minWidth: 30, paddingHorizontal: 8 },
  badgeText: { color: colors.onBrand, fontSize: 15, fontWeight: '700' },
  pinSpot: { position: 'absolute', right: 12, top: 12 },
  pin: { borderRadius: 19, height: 38, width: 38 },
  pinPress: { alignItems: 'center', height: 38, justifyContent: 'center', width: 38 },
});
