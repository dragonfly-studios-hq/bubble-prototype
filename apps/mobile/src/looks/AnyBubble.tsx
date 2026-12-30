import type { Bubble } from '@bubble/shared';

import { PairBubble } from './PairBubble';
import { SoapBubble } from './SoapBubble';
import { PLAIN_LOOK, steady, themeOf, THEMES } from './looks';

/** One of your bubbles as it appears in a list. A merge is drawn as the two it came from. If the second is gone, it gets a colour that never matches the first. */
export function AnyBubble({ bubble, size, news, initial }: { bubble: Bubble; size?: number; news?: boolean; /** Shown inside a plain, single bubble that has no photo. */ initial?: string }) {
  if (!bubble.merge) return <SoapBubble bubble={bubble} size={size} news={news} initial={initial} />;
  const { other } = bubble.merge;
  if (other) return <PairBubble first={bubble} second={{ id: `${bubble.id}-other`, look: other }} size={size} news={news} />;
  const first = THEMES.indexOf(themeOf(bubble.id, bubble.look));
  const spare = THEMES[(first + 1 + (steady(bubble.id) % (THEMES.length - 1))) % THEMES.length]!;
  return <PairBubble first={bubble} second={{ id: `${bubble.id}-other`, look: { ...PLAIN_LOOK, theme: spare.key } }} size={size} news={news} />;
}
