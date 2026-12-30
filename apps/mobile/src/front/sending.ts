// Sending something from a writing screen.
import { toBubbleError } from '@bubble/shared';
import { useState } from 'react';
import { Alert } from 'react-native';

/** Sends something once, and stays on the page with the words still there if it doesn't go through. */
export function useSend(after: () => void) {
  const [busy, setBusy] = useState(false);
  async function send(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      Alert.alert('That didn’t go through', toBubbleError(error).message);
      setBusy(false);
      return;
    }
    after();
  }
  return { busy, send };
}
