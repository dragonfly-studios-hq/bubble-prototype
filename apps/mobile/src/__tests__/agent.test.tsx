import type { EventDetail } from '@bubble/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { askOf, canMove, canSetPlace, describeStep, isAsk, withPlace } from '@/agent/useAgent';
import Agent from '@/app/(signed-in)/agent';
import { agent, api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ agent: { isOn: jest.fn(), ask: jest.fn() }, api: { listNudges: jest.fn(), setNudge: jest.fn(), removeNudge: jest.fn(), editPlan: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return { Redirect: ({ href }: { href: string }) => <Text>{`to ${href}`}</Text> };
});

const mockAgent = jest.mocked(agent);
const mockApi = jest.mocked(api);
const plan = { title: 'Brunch', hosting: true, phase: 'planned', localDate: '2030-01-08', localTime: '11:00', durationMinutes: null, polls: [] } as unknown as EventDetail;

describe('asking the agent', () => {
  it('knows when it is being spoken to', () => {
    expect([isAsk('@agent move it'), isAsk(' @Bubbled, hi'), isAsk('ask the @agent'), isAsk('@agents')]).toEqual([true, true, false, false]);
    expect(askOf('@agent: move it to Friday')).toBe('move it to Friday');
  });

  it('moves only your own plan, once its date is settled', () => {
    expect(canMove(plan)).toBe(true);
    expect([canMove({ ...plan, hosting: false }), canMove({ ...plan, localDate: null }), canMove({ ...plan, phase: 'over' }), canMove(undefined)]).toEqual([false, false, false, false]);
    expect(describeStep({ kind: 'move_plan', date: '2030-01-10', time: '19:00' }, plan)).toBe('Move Brunch to Thu, Jan 10, 7:00 PM?');
  });

  it('answers to @fizz, and describes the new steps', () => {
    expect([isAsk('@fizz set the place'), isAsk('@Fizz, hi'), isAsk('@fizzy')]).toEqual([true, true, false]);
    expect(describeStep({ kind: 'set_place', place: 'Beit Rima' }, plan)).toBe('Make Beit Rima the location of Brunch?');
    expect(describeStep({ kind: 'create_game', game: 'checkin', title: 'Run', activity: 'Did you run?', unit: null, theme: null, weeks: 2 })).toBe('Start a daily check-in, “Did you run?”, for 2 weeks?');
    expect(describeStep({ kind: 'create_game', game: 'question', title: 'Movies', activity: null, unit: null, theme: 'Movies', weeks: 1 })).toBe('Start a question of the day on Movies for 1 week?');
  });

  it('sets the place only on your own in-person plan, and picks or adds it', () => {
    const inPerson = { ...plan, locationKind: 'in_person', place: 'Cafe', placeLat: null, placeLng: null } as unknown as EventDetail;
    expect([canSetPlace(inPerson), canSetPlace({ ...inPerson, hosting: false }), canSetPlace({ ...inPerson, locationKind: 'online' }), canSetPlace(undefined)]).toEqual([true, false, false, false]);
    const lone = withPlace(inPerson, 'Beit Rima');
    expect(lone.rows.map((r) => r.place.label)).toEqual(['Beit Rima']);
    expect(lone.selected).toBe(lone.rows[0]!.key);
    const open = { ...inPerson, place: null, polls: [{ kind: 'place', options: [{ id: 'a', label: 'Cafe', votes: 1, chosen: false }, { id: 'b', label: 'Beit Rima', votes: 0, chosen: false }] }] } as unknown as EventDetail;
    expect(withPlace(open, 'beit rima').selected).toBe('b');
    const added = withPlace(open, 'Park');
    expect(added.rows.map((r) => r.place.label)).toEqual(['Cafe', 'Beit Rima', 'Park']);
    expect(added.rows.at(-1)!.key).toBe(added.selected);
  });

  it('stays out of sight while it is off', async () => {
    mockAgent.isOn.mockRejectedValueOnce(new Error('offline'));
    mockApi.listNudges.mockResolvedValue([]);
    render(<Agent />);
    expect(await screen.findByText('to /inbox')).toBeTruthy();
  });

  it('sets a reminder only after you agree', async () => {
    mockAgent.isOn.mockResolvedValue(true);
    mockApi.listNudges.mockResolvedValue([]);
    mockApi.setNudge.mockResolvedValue([]);
    mockAgent.ask.mockResolvedValue({ kind: 'remind', words: 'Order the cake', date: '2030-01-10', time: '09:00' });
    render(<Agent />);
    fireEvent.changeText(await screen.findByLabelText('What do you need?'), 'Remind me to order the cake');
    fireEvent.press(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('Remind you on Thu, Jan 10, 9:00 AM: Order the cake')).toBeTruthy();
    expect(mockApi.setNudge).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'Do it' }));
    await waitFor(() => expect(mockApi.setNudge).toHaveBeenCalledWith({ words: 'Order the cake', at: new Date('2030-01-10T09:00:00').toISOString(), requestId: expect.any(String) }));
  });
});
