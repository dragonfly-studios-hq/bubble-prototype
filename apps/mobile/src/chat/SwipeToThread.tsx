import { type ReactNode, useEffect, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';

/** How far to pull before letting go opens the thread. */
export const OPEN_AT = 72;
const MAX = 120;

/** True for a drag that is clearly sideways and to the left, so scrolling up and down is left alone. */
export const isSwipeLeft = (dx: number, dy: number) => dx < -12 && Math.abs(dx) > Math.abs(dy) * 2;
export const swipeOpens = (dx: number) => dx <= -OPEN_AT;

type Props = { onThread?(): void; children: ReactNode };

/** Pull a card to the left to reveal "Thread" and let go to open it. Without a thread to open, the card is left as it is. */
export function SwipeToThread({ onThread, children }: Props) {
  const [x] = useState(() => new Animated.Value(0));
  // The gesture lives as long as the card, so it asks for the latest handler when you let go.
  const [latest] = useState(() => {
    let current = onThread;
    return { set: (next?: () => void) => void (current = next), call: () => current?.() };
  });
  useEffect(() => latest.set(onThread), [latest, onThread]);
  const [pan] = useState(() => {
    const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => isSwipeLeft(g.dx, g.dy),
      onPanResponderMove: (_, g) => x.setValue(Math.max(-MAX, Math.min(0, g.dx))),
      onPanResponderRelease: (_, g) => {
        back();
        if (swipeOpens(g.dx)) latest.call();
      },
      onPanResponderTerminate: back,
    });
  });
  if (!onThread) return <>{children}</>;
  const show = x.interpolate({ inputRange: [-OPEN_AT, -24, 0], outputRange: [1, 0.3, 0], extrapolate: 'clamp' });
  return (
    <View accessibilityActions={[{ name: 'thread', label: 'Open the thread' }]} onAccessibilityAction={() => onThread()} style={styles.wrap} {...pan.panHandlers}>
      <Animated.View pointerEvents="none" style={[styles.hint, { opacity: show }]}>
        <Icon name="bubble.left" size={20} color={colors.ink} />
        <Text style={styles.hintText}>Thread</Text>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  hint: { alignItems: 'center', bottom: 0, gap: 2, justifyContent: 'center', position: 'absolute', right: 8, top: 0, width: 72 },
  hintText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
});
