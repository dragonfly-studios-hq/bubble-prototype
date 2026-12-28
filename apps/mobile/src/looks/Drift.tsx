import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

/** Lets a bubble bob a little, each at its own pace. It holds still for people who ask for less motion. */
export function Drift({ turn, style, children }: { turn: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [at] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let here = true;
    const time = 2600 + turn * 420;
    const step = (toValue: number) => Animated.timing(at, { toValue, duration: time, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const bob = Animated.loop(Animated.sequence([step(1), step(0)]));
    void AccessibilityInfo.isReduceMotionEnabled().then((calm) => {
      if (here && !calm) bob.start();
    }, () => undefined);
    return () => {
      here = false;
      bob.stop();
    };
  }, [at, turn]);
  const way = turn % 2 === 0 ? 1 : -1;
  const move = (far: number) => at.interpolate({ inputRange: [0, 1], outputRange: [-far, far] });
  return <Animated.View style={[style, { transform: [{ translateY: move(2.5 * way) }, { translateX: move(1.2) }] }]}>{children}</Animated.View>;
}
