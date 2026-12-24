import type { PinnedBubble } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Block } from './Sheet';
import { pinBadge } from './rules';

export type PinRow = PinnedBubble & { unread: number };

/** The bubbles the member pinned, the one with the latest activity first, each with how much is new in it. */
export function PinnedBlock({ pins, onOpen }: { pins: PinRow[]; onOpen(id: string): void }) {
  return (
    <Block title="Pinned">
      {pins.length === 0 ? <Text style={styles.empty}>Pin a bubble from the Bubbles tab and it shows up here.</Text> : null}
      {pins.map((pin) => (
        <Pressable
          key={pin.id}
          accessibilityRole="button"
          accessibilityLabel={pin.unread > 0 ? `Open ${pin.name}, ${pin.unread} new` : `Open ${pin.name}`}
          onPress={() => onOpen(pin.id)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Text numberOfLines={1} style={styles.name}>
            {pin.name}
          </Text>
          {pin.unread > 0 ? (
            <View accessible={false} style={styles.badge}>
              <Text style={styles.count}>{pinBadge(pin.unread)}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </Block>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.quiet, fontSize: 16, paddingHorizontal: 16, paddingVertical: 8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  pressed: { opacity: 0.6 },
  name: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '600' },
  badge: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 12, height: 24, justifyContent: 'center', minWidth: 24, paddingHorizontal: 7 },
  count: { color: '#fff', fontSize: 13, fontWeight: '700' },
});
