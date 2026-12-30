import type { Game } from '@bubble/shared';
import { render, screen, userEvent } from '@testing-library/react-native';

import { GameCards } from '@/games/GameCards';
import { addDays, gameLine, localDay, questionReady, winnersLine } from '@/games/rules';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useFocusEffect: jest.fn() }));

const game = (over: Partial<Game> = {}): Game => ({
  id: '00000000-0000-4000-8000-0000000000a1', bubbleId: '00000000-0000-4000-8000-0000000000b1', kind: 'checkin', title: 'Run club', theme: null,
  activity: 'Did you run today?', unit: 'km', startsOn: '2027-03-01', endsOn: '2027-03-14', weeks: 2, state: 'running', endedEarly: false, players: 4,
  myPoints: 3, myRank: 2, playedToday: false, winners: [], queued: 0, ...over,
});

describe('game dates', () => {
  it('uses the phone’s own calendar day and counts across month ends', () => {
    expect(localDay(new Date(2027, 0, 31, 23, 59))).toBe('2027-01-31');
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-12-31', 7)).toBe('2028-01-07');
  });
});

describe('game text', () => {
  it('names winners, ties and an empty board', () => {
    expect(winnersLine([])).toBe('Nobody scored');
    expect(winnersLine(['Ana'])).toBe('Ana won');
    expect(winnersLine(['Ana', 'Ben'])).toBe('Ana and Ben tied');
    expect(winnersLine(['Ana', 'Ben', 'Cy'])).toBe('3 people tied');
  });

  it('says what a game is waiting for', () => {
    expect(gameLine(game())).toBe('Did you run today?');
    expect(gameLine(game({ playedToday: true }))).toBe('You checked in today');
    expect(gameLine(game({ kind: 'question' }))).toBe('Today’s question is waiting');
    expect(gameLine(game({ state: 'upcoming' }))).toBe('Starts Mar 1');
    expect(gameLine(game({ state: 'complete', winners: ['Ana'] }))).toBe('Ana won · ended Mar 14');
  });

  it('wants a question, two answers and a right one', () => {
    expect(questionReady('Q?', ['a', 'b', '', ''], 0)).toBe(true);
    expect(questionReady('Q?', ['a', '', '', ''], 0)).toBe(false);
    expect(questionReady('Q?', ['a', 'b', '', ''], null)).toBe(false);
    expect(questionReady('Q?', ['a', 'b', '', ''], 3)).toBe(false);
    expect(questionReady('  ', ['a', 'b', '', ''], 0)).toBe(false);
  });
});

describe('GameCards', () => {
  it('shows running games, leaves finished ones to the list, and opens the round', async () => {
    render(<GameCards games={[game(), game({ id: '00000000-0000-4000-8000-0000000000a2', title: 'Old quiz', state: 'complete' })]} />);
    expect(screen.queryByText('Old quiz')).toBeNull();
    expect(screen.getByText('3 points · #2 of 4')).toBeTruthy();
    await userEvent.press(screen.getByLabelText('Run club. Did you run today?'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/game/[id]', params: { id: '00000000-0000-4000-8000-0000000000a1' } });
  });
});
