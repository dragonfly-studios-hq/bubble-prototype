import { useEffect, useRef, useState } from 'react';

import { planAssist } from '@/lib/supabase';
import { readPlan } from './read';
import { autofillPatch, type AutofillField, type AutofillValues } from './form';

export const MIN_DESCRIPTION = 8;
/** How long the host has to stop typing before the description is read. */
export const AUTOFILL_DELAY_MS = 1500;

export type AutofillState = { kind: 'idle' } | { kind: 'working' } | { kind: 'done'; filled: AutofillField[] };
const IDLE: AutofillState = { kind: 'idle' };

const todayIn = (zone: string) => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

type Options = {
  description: string;
  zone: string;
  /** The form as it is now. */
  read(): AutofillValues;
  /** Put values on the form. */
  apply(patch: Partial<AutofillValues>): void;
};

/**
 * Reads the description once the host stops typing and fills in the parts of the form they haven't touched. It never
 * runs from a button. When the service isn't set up, or fails, the phone reads what it can.
 * Call `lock` when the host edits a part by hand, so autofill leaves it alone from then on.
 */
export function useAutofill({ description, zone, read, apply }: Options) {
  const [state, setState] = useState<AutofillState>(IDLE);
  const locked = useRef(new Set<AutofillField>());
  const previous = useRef<Partial<AutofillValues> | null>(null);
  const latest = useRef({ read, apply });
  useEffect(() => {
    latest.current = { read, apply };
  });

  useEffect(() => {
    if (description.trim().length < MIN_DESCRIPTION) return;
    let live = true;
    const timer = setTimeout(() => {
      setState({ kind: 'working' });
      const today = todayIn(zone);
      planAssist
        .autofill(description.trim(), today, zone)
        .catch(() => null)
        .then((read) => {
          if (!live) return;
          const found = read ?? readPlan(description, today);
          const current = latest.current.read();
          const { patch, filled } = autofillPatch(found, current, locked.current);
          if (filled.length === 0) return setState(IDLE);
          previous.current = Object.fromEntries(Object.keys(patch).map((key) => [key, current[key as keyof AutofillValues]]));
          latest.current.apply(patch);
          setState({ kind: 'done', filled });
        })
        .catch(() => live && setState(IDLE));
    }, AUTOFILL_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      setState((was) => (was.kind === 'idle' ? was : IDLE));
    };
  }, [description, zone]);

  return {
    state,
    lock: (field: AutofillField) => void locked.current.add(field),
    /** Puts back what autofill changed, and stops it changing those parts again. */
    undo() {
      if (state.kind !== 'done' || !previous.current) return;
      latest.current.apply(previous.current);
      for (const field of state.filled) locked.current.add(field);
      setState(IDLE);
    },
  };
}
