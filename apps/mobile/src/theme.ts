import { DynamicColorIOS, type ColorValue } from 'react-native';

import { DARK } from './dark';

type Pair = { light: string; dark: string };

// Colours that follow light and dark by themselves, so screens keep one stylesheet. Typed as strings because every
// style and most native props take them; the few that need a plain value go through `plain`.
const pair = (light: string, dark: string) => DynamicColorIOS({ light, dark }) as unknown as string;

/**
 * In the light the page is neutral. In the dark it is midnight blue. Cards are candy colored in both,
 * so anything on a card uses `paperInk` and its neighbors, which never change.
 */
export const colors = {
  /** Buttons, links and anything chosen. Text on it is `onBrand`. */
  brand: pair('#17131b', '#ffffff'),
  onBrand: pair('#ffffff', DARK.onBrand),
  ink: pair('#17131b', DARK.ink),
  quiet: pair('#635b6b', DARK.quiet),
  canvas: pair('#f8f6fa', DARK.canvas),
  card: pair('#ffffff', DARK.card),
  /** A step away from the card: chosen rows, quiet buttons, empty pictures. */
  wash: pair('#ece8f0', DARK.wash),
  /** Behind words the app has noticed. */
  mark: pair('#dccfff', '#3f62a6'),
  /** Somebody's name, while you type it. */
  tag: pair('#c02a7c', '#ffb9dc'),
  /** A quiet button on a bubble's card. */
  veil: 'rgba(23, 19, 27, 0.09)',
  /** Words and main buttons on a candy card. Button words are `onPaperInk`. */
  paperInk: '#17131b',
  onPaperInk: '#ffffff',
  /** Smaller words on a bubble's card. */
  onPaper: 'rgba(23, 19, 27, 0.74)',
  /** Outlines and dividers. See-through greys, because borders can't follow light and dark themselves: see `useLines`. */
  edge: 'rgba(125, 112, 138, 0.28)',
  line: 'rgba(125, 112, 138, 0.8)',
  danger: pair('#b3261e', '#ff9088'),
  /** A chosen option. */
  good: pair('#2e8b57', '#6fcf97'),
  dangerWash: pair('#fdf0ee', DARK.dangerWash),
  /** Always dark: behind pictures and videos, whatever the mode. */
  night: '#0e0b11',
  onNight: '#ffffff',
} as const;

/** A dynamic colour as the plain value for one mode, for native views that don't follow light and dark themselves. */
export function plain(color: ColorValue, mode: 'light' | 'dark'): string {
  const dynamic = (color as unknown as { dynamic?: Pair }).dynamic;
  return dynamic ? dynamic[mode] : (color as string);
}

export const radius = { card: 22, control: 14 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
