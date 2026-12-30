import type { AgentStep, EventDetail } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';

import { editPlanInput, initialDates, initialPlaces, newKey, type PlaceRow } from '@/events/editPlan';
import { deviceTimeZone, formatClock, formatDay, toDateString } from '@/events/rules';
import { localDay } from '@/games/rules';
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

const MENTION = /^@(fizz|agent|bubbled)\b[\s,:]*/i;
export const isAsk = (text: string) => MENTION.test(text.trim());
export const askOf = (text: string) => text.trim().replace(MENTION, '');

/** A plan with one settled date can be moved. One still being voted on is changed on its own page. */
export const canMove = (event: EventDetail | undefined): event is EventDetail =>
  !!event && event.hosting && event.phase === 'planned' && !!event.localDate && initialDates(event).rows.length === 1;

/** The host of an in-person plan that hasn't happened yet can have its place set. */
export const canSetPlace = (event: EventDetail | undefined): event is EventDetail =>
  !!event && event.hosting && event.phase === 'planned' && event.locationKind !== 'online';

/** The place rows with `label` made the chosen one: an option already there is picked, otherwise it is added. A lone place is replaced. */
export function withPlace(event: EventDetail, label: string) {
  const { rows } = initialPlaces(event);
  const same = rows.find((row) => row.place.label.trim().toLowerCase() === label.toLowerCase());
  if (same) return { rows, selected: same.key };
  const added: PlaceRow = { key: newKey(), id: null, votes: 0, place: { label } };
  const kept = rows.length > 1 ? rows : [];
  return { rows: [...kept, added], selected: added.key };
}

/** What the step says on its card. */
export function describeStep(step: AgentStep, event?: EventDetail): string {
  if (step.kind === 'say') return step.words;
  if (step.kind === 'set_place') return `Make ${step.place} the location of ${event?.title ?? 'the plan'}?`;
  if (step.kind === 'create_game') {
    const length = `${step.weeks} ${step.weeks === 1 ? 'week' : 'weeks'}`;
    return step.game === 'checkin'
      ? `Start a daily check-in, “${step.activity}”, for ${length}?`
      : `Start a question of the day for ${length}?`;
  }
  const when = `${formatDay(step.date)}, ${formatClock(step.time)}`;
  return step.kind === 'move_plan' ? `Move ${event?.title ?? 'the plan'} to ${when}?` : `Remind you on ${when}: ${step.words}`;
}

type Where = { bubbleId?: string; isAdmin?: boolean };

/** Asks Fizz, holds the step it suggests, and carries it out only when told to. */
export function useAgent(event?: EventDetail, where: Where = {}) {
  const action = useAction();
  const [step, setStep] = useState<AgentStep | null>(null);
  const [requestId, setRequestId] = useState('');
  const canGame = !!where.bubbleId && where.isAdmin === true;

  const ask = (words: string) =>
    action.run(async () => {
      const now = new Date();
      const plan = canMove(event) ? { title: event.title, date: event.localDate!, time: event.localTime } : null;
      const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setRequestId(randomUUID());
      setStep(await agent.ask({ ask: words, today: toDateString(now), now: clock, plan, can: { place: canSetPlace(event), game: canGame } }));
    });

  const agree = () =>
    action.run(async () => {
      if (step?.kind === 'remind') await api.setNudge({ words: step.words, at: new Date(`${step.date}T${step.time}:00`).toISOString(), requestId });
      if (step?.kind === 'create_game' && where.bubbleId) {
        const today = localDay();
        await api.createGame({
          bubbleId: where.bubbleId,
          kind: step.game,
          title: step.title,
          activity: step.activity,
          unit: step.unit,
          startsOn: today,
          weeks: step.weeks,
          today,
          timeZone: deviceTimeZone(),
          requestId,
        });
      }
      if (step?.kind === 'set_place' && canSetPlace(event)) {
        const dates = initialDates(event);
        const places = withPlace(event, step.place);
        await api.editPlan(
          editPlanInput({
            event,
            title: event.title,
            note: event.note,
            link: event.link ?? '',
            dates: dates.rows,
            dateSelected: dates.selected,
            places: places.rows,
            placeSelected: places.selected,
            resendDates: false,
            resendPlaces: false,
            pollCloses: null,
          }),
        );
      }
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
