import type { AgentStep, EventDetail } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';

import { editPlanInput, initialDates, initialPlaces } from '@/events/editPlan';
import { formatClock, formatDay, toDateString } from '@/events/rules';
import { agent, api } from '@/lib/supabase';
import { useAction } from '@/ui/useAction';

let known: boolean | null = null;

/** Whether the agent is switched on. Anything uncertain counts as off, so nobody sees a helper that can't help. */
export function useAgentOn(): boolean {
  const [on, setOn] = useState(known ?? false);
  useEffect(() => {
    if (known !== null) return;
    let live = true;
    agent
      .isOn()
      .then((value) => {
        known = value;
        if (live) setOn(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return on;
}

const MENTION = /^@(agent|bubbled)\b[\s,:]*/i;
export const isAsk = (text: string) => MENTION.test(text.trim());
export const askOf = (text: string) => text.trim().replace(MENTION, '');

/** A plan with one settled date can be moved. One still being voted on is changed on its own page. */
export const canMove = (event: EventDetail | undefined): event is EventDetail =>
  !!event && event.hosting && event.phase === 'planned' && !!event.localDate && initialDates(event).rows.length === 1;

/** What the step says on its card. */
export function describeStep(step: AgentStep, event?: EventDetail): string {
  if (step.kind === 'say') return step.words;
  const when = `${formatDay(step.date)}, ${formatClock(step.time)}`;
  return step.kind === 'move_plan' ? `Move ${event?.title ?? 'the plan'} to ${when}?` : `Remind you on ${when}: ${step.words}`;
}

/** Asks the agent, holds the step it suggests, and carries it out only when told to. */
export function useAgent(event?: EventDetail) {
  const action = useAction();
  const [step, setStep] = useState<AgentStep | null>(null);
  const [requestId, setRequestId] = useState('');

  const ask = (words: string) =>
    action.run(async () => {
      const now = new Date();
      const plan = canMove(event) ? { title: event.title, date: event.localDate!, time: event.localTime } : null;
      const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setRequestId(randomUUID());
      setStep(await agent.ask({ ask: words, today: toDateString(now), now: clock, plan }));
    });

  const agree = () =>
    action.run(async () => {
      if (step?.kind === 'remind') await api.setNudge({ words: step.words, at: new Date(`${step.date}T${step.time}:00`).toISOString(), requestId });
      if (step?.kind === 'move_plan' && canMove(event)) {
        const dates = initialDates(event);
        const places = initialPlaces(event);
        await api.editPlan(
          editPlanInput({
            event,
            title: event.title,
            note: event.note,
            link: event.link ?? '',
            dates: dates.rows.map((row) => ({ ...row, slot: { ...row.slot, date: step.date, time: step.time } })),
            dateSelected: dates.rows[0]!.key,
            places: places.rows,
            placeSelected: places.selected,
            resendDates: false,
            resendPlaces: false,
            pollCloses: null,
          }),
        );
      }
      setStep(null);
    });

  return { step, busy: action.busy, problem: action.problem, ask, agree, dismiss: () => setStep(null) };
}
