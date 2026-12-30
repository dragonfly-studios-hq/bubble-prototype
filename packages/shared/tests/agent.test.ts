import { describe, expect, it } from 'vitest';

import { agentMessages, parseStep, readPlan } from '../../../supabase/functions/_shared/agent';

const TODAY = '2030-01-05';
const plan = { title: 'Dumplings', date: '2030-01-08', time: '19:00' };
const parse = (value: unknown, about: typeof plan | null = plan) => parseStep(JSON.stringify(value), TODAY, about);

describe('the agent', () => {
  it('only offers to move a plan that is there', () => {
    expect(agentMessages('move it', TODAY, '10:00', plan)[0]!.content).toContain('move_plan');
    expect(agentMessages('move it', TODAY, '10:00', null)[0]!.content).not.toContain('move_plan');
    expect(parse({ kind: 'move_plan', date: '2030-01-10', time: '19:00' })).toEqual({ kind: 'move_plan', date: '2030-01-10', time: '19:00' });
    expect(parse({ kind: 'move_plan', date: '2030-01-10', time: '19:00' }, null).kind).toBe('say');
    expect(parse(plan && { kind: 'move_plan', date: plan.date, time: plan.time }).kind).toBe('say');
  });

  it('offers places and games only to someone who could do them', () => {
    const place = { kind: 'set_place', place: ' Beit  Rima ' };
    const game = { kind: 'create_game', game: 'checkin', title: 'Run club', activity: 'Did you run today?', unit: 'km', weeks: 4 };
    const as = (value: unknown, can: { place?: boolean; game?: boolean }) => parseStep(JSON.stringify(value), TODAY, null, can);
    expect(agentMessages('x', TODAY, '10:00', null, {})[0]!.content).not.toMatch(/set_place|create_game/);
    expect(agentMessages('x', TODAY, '10:00', null, { place: true, game: true })[0]!.content).toMatch(/set_place[\s\S]*create_game/);
    expect(as(place, { place: true })).toEqual({ kind: 'set_place', place: 'Beit Rima' });
    expect(as(place, {}).kind).toBe('say');
    expect(as(game, { game: true })).toEqual({ kind: 'create_game', game: 'checkin', title: 'Run club', activity: 'Did you run today?', unit: 'km', theme: null, weeks: 4 });
    expect(as(game, { place: true }).kind).toBe('say');
  });

  it('drops a game that is missing what it needs, and defaults the length', () => {
    const as = (value: unknown) => parseStep(JSON.stringify(value), TODAY, null, { game: true });
    expect(as({ kind: 'create_game', game: 'checkin', title: 'Run' }).kind).toBe('say');
    expect(as({ kind: 'create_game', game: 'question', title: 'Movies' }).kind).toBe('say');
    expect(as({ kind: 'create_game', game: 'chess', title: 'x', theme: 'y' }).kind).toBe('say');
    expect(as({ kind: 'create_game', game: 'question', theme: 'Movies', weeks: 9 })).toEqual({ kind: 'create_game', game: 'question', title: 'Movies', activity: null, unit: null, theme: 'Movies', weeks: 2 });
  });

  it('reads a reminder', () => {
    expect(parse({ kind: 'remind', words: ' Bring  cake ', date: '2030-01-06', time: '09:00' })).toEqual({ kind: 'remind', words: 'Bring cake', date: '2030-01-06', time: '09:00' });
  });

  it('answers in words when the reply is no use', () => {
    for (const bad of [{ kind: 'delete_bubble' }, { kind: 'remind', words: 'x', date: '2030-01-04', time: '09:00' }, { kind: 'remind', words: 'x', date: '2030-02-30', time: '09:00' }, { kind: 'move_plan', date: '2030-01-10', time: '25:00' }]) {
      expect(parse(bad).kind).toBe('say');
    }
    expect(parseStep('sorry', TODAY, null).kind).toBe('say');
    expect(parseStep(undefined, TODAY, null).kind).toBe('say');
  });

  it('ignores a plan it cannot read', () => {
    expect(readPlan(plan)).toEqual(plan);
    expect(readPlan({ ...plan, time: null })).toBeNull();
    expect(readPlan('x')).toBeNull();
  });
});
