import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation } from 'react-native';

/** Whether the tabs above the chat are put away to give it more room. Moves gently, unless less motion is asked for. */
export function useFold() {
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
      if (!calm) LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
      setFolded(away);
    },
    [folded, calm],
  );
  return { folded, fold };
}
