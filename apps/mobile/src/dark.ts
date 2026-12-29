import * as SecureStore from 'expo-secure-store';

/** The dark mode someone picked. Light looks the same either way. */
export type DarkKey = 'burgundy' | 'midnight';
export type DarkPalette = { canvas: string; card: string; wash: string; ink: string; quiet: string; onBrand: string; dangerWash: string; /** Card colors: starting a bubble, and a plan. */ home: string; plan: string };

export const DARKS: { key: DarkKey; label: string }[] = [
  { key: 'burgundy', label: 'Burgundy' },
  { key: 'midnight', label: 'Midnight' },
];

export const PALETTES: Record<DarkKey, DarkPalette> = {
  burgundy: { canvas: '#4a0f22', card: '#611a31', wash: '#7a2a43', ink: '#fff3ec', quiet: '#dcabb8', onBrand: '#33101b', dangerWash: '#7a1a1f', home: '#ffb9c4', plan: '#ffe3b8' },
  midnight: { canvas: '#12264d', card: '#1c3566', wash: '#2b487f', ink: '#f3f6ff', quiet: '#a9bbe0', onBrand: '#0e1a33', dangerWash: '#52243f', home: '#a9cbff', plan: '#a9cbff' },
};

const KEY = 'dark';

function saved(): DarkKey {
  try {
    return SecureStore.getItem(KEY) === 'midnight' ? 'midnight' : 'burgundy';
  } catch {
    return 'burgundy';
  }
}

/** Read once, before any screen makes its styles. Picking the other one opens the app again. */
export const darkKey = saved();
export const DARK = PALETTES[darkKey];

export const saveDark = (key: DarkKey) => SecureStore.setItemAsync(KEY, key);
