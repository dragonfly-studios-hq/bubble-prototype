import type { EventDetail } from '@bubble/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { askOf, canMove, describeStep, isAsk } from '@/agent/useAgent';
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
