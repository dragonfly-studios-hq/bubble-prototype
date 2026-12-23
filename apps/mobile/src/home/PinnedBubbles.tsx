import type { PinnedBubble } from '@bubble/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { movePin } from './rules';

type Props = {
  pins: PinnedBubble[];
  reordering: boolean;
  busy: boolean;
  onOpen(id: string): void;
  onMove(pins: PinnedBubble[]): void;
  onUnpin(id: string): void;
  onToggleReorder(): void;
};

/** Shortcuts to the bubbles a person chose, in the order they chose. */
export function PinnedBubbles({ pins, reordering, busy, onOpen, onMove, onUnpin, onToggleReorder }: Props) {
  return (
    <View style={styles.list}>
      {pins.map((pin, index) => (
        <View key={pin.id} style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${pin.name}`}
            disabled={reordering}
            onPress={() => onOpen(pin.id)}
            style={({ pressed }) => [styles.name, pressed && styles.pressed]}>
            <Text style={styles.nameText}>{pin.name}</Text>
          </Pressable>
          {reordering ? (
            <View style={styles.tools}>
              <Tool label={`Move ${pin.name} up`} glyph="↑" disabled={busy || index === 0} onPress={() => onMove(movePin(pins, index, -1))} />
              <Tool
                label={`Move ${pin.name} down`}
                glyph="↓"
                disabled={busy || index === pins.length - 1}
                onPress={() => onMove(movePin(pins, index, 1))}
              />
              <Tool label={`Unpin ${pin.name}`} glyph="✕" disabled={busy} onPress={() => onUnpin(pin.id)} />
            </View>
          ) : null}
        </View>
      ))}
      {pins.length > 1 || reordering ? (
        <Button label={reordering ? 'Done' : 'Reorder pinned bubbles'} variant="quiet" onPress={onToggleReorder} />
      ) : null}
    </View>
  );
}

function Tool({ label, glyph, disabled, onPress }: { label: string; glyph: string; disabled: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.tool, disabled && styles.dim]}>
      <Text style={styles.glyph}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  name: { backgroundColor: colors.wash, borderRadius: 14, flex: 1, paddingHorizontal: 16, paddingVertical: 14 },
  pressed: { opacity: 0.7 },
  nameText: { color: colors.brand, fontSize: 17, fontWeight: '700' },
  tools: { flexDirection: 'row', gap: 6 },
  tool: { alignItems: 'center', backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 12, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  dim: { opacity: 0.4 },
  glyph: { color: colors.ink, fontSize: 18, fontWeight: '700' },
});
