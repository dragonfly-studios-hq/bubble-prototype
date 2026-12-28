import { DynamicColorIOS, type ColorValue } from 'react-native';

type Pair = { light: string; dark: string };

// Colours that follow light and dark by themselves, so screens keep one stylesheet. Typed as strings because every
// style and most native props take them; the few that need a plain value go through `plain`.
const pair = (light: string, dark: string) => DynamicColorIOS({ light, dark }) as unknown as string;

/**
 * The page is neutral on purpose: buttons are plain black or white, and colour comes from each bubble's own theme.
 */
export const colors = {
  /** Buttons, links and anything chosen. Text on it is `onBrand`. */
  brand: pair('#17131b', '#ffffff'),
  onBrand: pair('#ffffff', '#141017'),
  ink: pair('#17131b', '#f8f5fa'),
  quiet: pair('#635b6b', '#b5adbc'),
  canvas: pair('#f8f6fa', '#0e0b11'),
  card: pair('#ffffff', '#1b1720'),
  /** A step away from the card: chosen rows, quiet buttons, empty pictures. */
  wash: pair('#ece8f0', '#2a2431'),
  /** A quiet button on a bubble's card. */
  veil: pair('rgba(23, 19, 27, 0.09)', 'rgba(255, 255, 255, 0.2)'),
  /** Smaller words on a bubble's card. */
  onPaper: pair('rgba(23, 19, 27, 0.74)', 'rgba(255, 255, 255, 0.88)'),
  /** Outlines and dividers. See-through greys, because borders can't follow light and dark themselves: see `useLines`. */
  edge: 'rgba(125, 112, 138, 0.28)',
  line: 'rgba(125, 112, 138, 0.8)',
  danger: pair('#b3261e', '#ff9088'),
  /** A chosen option. */
  good: pair('#2e8b57', '#6fcf97'),
  dangerWash: pair('#fdf0ee', '#371b1b'),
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
