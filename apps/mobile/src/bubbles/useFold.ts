import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, LayoutAnimation, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

type Scrolled = NativeSyntheticEvent<NativeScrollEvent>;

/** Whether the top of a bubble is folded small and its tabs put away, to give what's below more room. Typing folds it too while the bubble is `showing`. */
export function useFold(showing: boolean) {
  const [folded, setFolded] = useState(false);
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    let here = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => here && setCalm(on), () => undefined);
    return () => {
      here = false;
    };
  }, []);
  const fold = useCallback(
    (away: boolean) => {
      if (away === folded) return;
      if (!calm) LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity'));
      setFolded(away);
    },
    [folded, calm],
  );
  useEffect(() => {
    if (!showing) return;
    const typing = Keyboard.addListener('keyboardWillShow', () => fold(true));
    return () => typing.remove();
  }, [showing, fold]);
  return { folded, fold };
}

/** Tells `onFold` about swipes on a list: up is true, down is false. Only the finger counts, not the glide or the bounce after it. */
export function useSwipes(onFold: ((away: boolean) => void) | undefined, upsideDown = false) {
  const from = useRef<number | null>(null);
  return useMemo(
    () =>
      onFold
        ? {
            onScroll: ({ nativeEvent }: Scrolled) => {
              if (from.current === null) return;
              const moved = nativeEvent.contentOffset.y - from.current;
              if (Math.abs(moved) > 24) onFold(moved > 0 !== upsideDown);
            },
            onScrollBeginDrag: ({ nativeEvent }: Scrolled) => {
              from.current = nativeEvent.contentOffset.y;
            },
            onScrollEndDrag: () => {
              from.current = null;
            },
            scrollEventThrottle: 16,
          }
        : {},
    [onFold, upsideDown],
  );
}
