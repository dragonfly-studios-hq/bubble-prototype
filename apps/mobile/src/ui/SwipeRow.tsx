import { useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';

const REVEAL = 84;

type Props = {
  /** Names the row for screen readers, and the delete action. */
  label: string;
  children: ReactNode;
  onPress(): void;
  /** Without this the row can't be deleted, so there is no swipe. */
  onDelete?: () => void;
};

/** A tappable row. Sliding it left uncovers Delete; VoiceOver gets the same as a custom action. */
export function SwipeRow({ label, children, onPress, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [{ x, pan, settle }] = useState(() => {
    const value = new Animated.Value(0);
    const from = { x: 0 };
    const to = (target: number) => {
      setOpen(target !== 0);
      Animated.spring(value, { toValue: target, useNativeDriver: true, bounciness: 0 }).start();
    };
    const responder = PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => value.stopAnimation((current) => (from.x = current)),
      onPanResponderMove: (_e, g) => value.setValue(Math.max(-REVEAL * 1.4, Math.min(0, from.x + g.dx))),
      onPanResponderRelease: (_e, g) => to(from.x + g.dx < -REVEAL / 2 ? -REVEAL : 0),
      onPanResponderTerminate: () => to(0),
    });
    return { x: value, pan: responder, settle: to };
  });

  if (!onDelete) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
        {children}
      </Pressable>
    );
  }
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityElementsHidden={!open}
        accessibilityLabel={`Delete ${label}`}
        accessibilityRole="button"
        importantForAccessibility={open ? 'yes' : 'no-hide-descendants'}
        onPress={onDelete}
        style={styles.delete}>
        <Text style={styles.deleteText}>Delete</Text>
      </Pressable>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>
        <Pressable
          accessibilityActions={[{ name: 'delete', label: `Delete ${label}` }]}
          accessibilityLabel={label}
          accessibilityRole="button"
          onAccessibilityAction={(event) => event.nativeEvent.actionName === 'delete' && onDelete()}
          onPress={() => (open ? settle(0) : onPress())}
          style={styles.row}>
          {children}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 14, overflow: 'hidden' },
  row: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  delete: {
    alignItems: 'center',
    backgroundColor: colors.danger,
    bottom: 0,
    justifyContent: 'center',
    position: 'absolute',
    right: 0,
    top: 0,
    width: REVEAL,
  },
  deleteText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
