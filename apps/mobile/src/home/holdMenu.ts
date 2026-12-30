export type HoldAction = 'pin' | 'mute' | 'leave';

/** What holding a bubble on the home page offers, in order, with the labels the action sheet shows. */
export function holdMenu(pinned: boolean, muted: boolean) {
  const actions: HoldAction[] = ['pin', 'mute', 'leave'];
  const labels: Record<HoldAction, string> = { pin: pinned ? 'Unpin' : 'Pin to the front', mute: muted ? 'Unmute' : 'Mute', leave: 'Leave' };
  return { actions, options: [...actions.map((action) => labels[action]), 'Cancel'], destructiveButtonIndex: actions.indexOf('leave'), cancelButtonIndex: actions.length };
}
