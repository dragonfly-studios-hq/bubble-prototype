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
