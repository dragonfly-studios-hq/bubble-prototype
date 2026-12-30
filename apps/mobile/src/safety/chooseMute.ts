import { ActionSheetIOS } from 'react-native';

import { MUTE_FOR } from '@/safety/rules';

/** Asks how long to mute a bubble for, then calls `onPick` with the hours (null for until it is turned back on). */
export function chooseMute(onPick: (hours: number | null) => void) {
  ActionSheetIOS.showActionSheetWithOptions({ title: 'Mute this bubble', options: [...MUTE_FOR.map((m) => m.label), 'Cancel'], cancelButtonIndex: MUTE_FOR.length }, (index) => {
    const choice = MUTE_FOR[index];
    if (choice) onPick(choice.hours);
  });
}
