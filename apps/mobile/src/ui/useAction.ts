import { toBubbleError, type BubbleError } from '@bubble/shared';
import { useCallback, useState } from 'react';

// Runs one mutation at a time and keeps the busy flag and error message for the screen to show.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = useCallback(async (action: () => Promise<void>, onFailure?: (error: BubbleError) => void) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      return true;
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      onFailure?.(failure);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, problem, run, clear: () => setProblem(null) };
}
