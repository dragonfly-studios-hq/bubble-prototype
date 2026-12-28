import { useColorScheme } from 'react-native';

import { colors, plain } from '@/theme';

const lines = (mode: 'light' | 'dark') => ({ chosen: { borderColor: plain(colors.brand, mode) }, cutout: { borderColor: plain(colors.canvas, mode) } });
const LINES = { light: lines('light'), dark: lines('dark') };

/**
 * Outlines that differ between light and dark. A border given a dynamic colour is redrawn in the phone's mode, not the
 * one chosen in the app, so borders take a plain value: `chosen` marks a selection, `cutout` matches the page.
 */
export function useLines() {
  return LINES[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
