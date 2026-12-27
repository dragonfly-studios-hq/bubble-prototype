import type { Bubble, BubbleBackdrop, BubbleCover, BubbleLook, BubbleTheme, NameStyle } from '@bubble/shared';
import type { TextStyle } from 'react-native';

export type Theme = { key: BubbleTheme; label: string; a: string; b: string; mine: string; onMine: string };

/** Ready-made sets, so words stay readable whatever a group picks. `mine` is your own chat message. */
export const THEMES: Theme[] = [
  { key: 'pearl', label: 'Pearl', a: '#f3a9cf', b: '#9ccdf5', mine: '#6b3f63', onMine: '#ffffff' },
  { key: 'midnight', label: 'Midnight', a: '#3f63ff', b: '#7a4dff', mine: '#2f4fd8', onMine: '#ffffff' },
  { key: 'lagoon', label: 'Lagoon', a: '#1fc7c1', b: '#2b8be0', mine: '#0b6f78', onMine: '#ffffff' },
  { key: 'cherry', label: 'Cherry', a: '#ff2f62', b: '#b0246e', mine: '#b3123f', onMine: '#ffffff' },
  { key: 'moss', label: 'Moss', a: '#79b956', b: '#2f8a6c', mine: '#3b6833', onMine: '#ffffff' },
  { key: 'butter', label: 'Butter', a: '#ffd84d', b: '#f7b7a0', mine: '#f3d25c', onMine: '#211a05' },
];

export const NAME_STYLES: { key: NameStyle; label: string }[] = [
  { key: 'clean', label: 'Clean' },
  { key: 'poster', label: 'Poster' },
  { key: 'classic', label: 'Classic' },
];

/** Typefaces every iPhone has, so a name looks the same for everyone. */
export function nameFont(style: NameStyle, size: number): TextStyle {
  if (style === 'poster') return { fontFamily: 'AvenirNextCondensed-Heavy', fontSize: size * 1.16, letterSpacing: -0.3 };
  if (style === 'classic') return { fontFamily: 'Didot-Bold', fontSize: size, letterSpacing: -0.3 };
  return { fontSize: size, fontWeight: '700', letterSpacing: -0.6 };
}

type Preset = Exclude<BubbleCover, 'photo'>;

export const COVERS: { key: Preset; label: string; image: number }[] = [
  { key: 'candles', label: 'Candles', image: require('../../assets/looks/candles.jpg') },
  { key: 'disco', label: 'Mirror ball', image: require('../../assets/looks/disco.jpg') },
  { key: 'dusk', label: 'Sunset', image: require('../../assets/looks/dusk.jpg') },
  { key: 'pool', label: 'Pool', image: require('../../assets/looks/pool.jpg') },
];

export const FILMS: number[] = [
  require('../../assets/looks/film-1.png'),
  require('../../assets/looks/film-2.png'),
  require('../../assets/looks/film-3.png'),
  require('../../assets/looks/film-4.png'),
];

/** A small steady number for a bubble, so one nobody has styled still looks the same every time and to everyone. */
export function steady(id: string): number {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return sum;
}

export const PLAIN_LOOK: BubbleLook = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null };

export function themeOf(id: string, look: BubbleLook = PLAIN_LOOK): Theme {
  return THEMES.find((theme) => theme.key === look.theme) ?? THEMES[steady(id) % THEMES.length]!;
}

export const BACKDROPS: { key: BubbleBackdrop; label: string }[] = [
  { key: 'foam', label: 'Foam' },
  { key: 'film', label: 'Soap film' },
];

/** The backdrop a host picked, or a steady one of the bubble's own. */
export const backdropOf = (id: string, look: BubbleLook = PLAIN_LOOK): BubbleBackdrop => look.backdrop ?? BACKDROPS[steady(id) % BACKDROPS.length]!.key;

export const filmOf = (id: string) => FILMS[steady(id) % FILMS.length]!;

/** What the drawing parts need: which bubble it is and how it looks. */
export type Dressed = Pick<Bubble, 'id' | 'name' | 'look'>;
