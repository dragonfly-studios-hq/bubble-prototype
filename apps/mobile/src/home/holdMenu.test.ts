import { holdMenu } from './holdMenu';

describe('holdMenu', () => {
  it('offers pin, mute and leave, with cancel last', () => {
    expect(holdMenu(false, false)).toEqual({ actions: ['pin', 'mute', 'leave'], options: ['Pin to the front', 'Mute', 'Leave', 'Cancel'], destructiveButtonIndex: 2, cancelButtonIndex: 3 });
  });

  it('offers to undo what is already done', () => {
    expect(holdMenu(true, true).options).toEqual(['Unpin', 'Unmute', 'Leave', 'Cancel']);
  });
});
