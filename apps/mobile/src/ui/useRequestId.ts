import { randomUUID } from 'expo-crypto';
import { useState } from 'react';

/**
 * One request id per draft, so retrying after a dropped connection returns the original post or reply
 * instead of creating a second one. The id changes when `scope` changes or `renew` is called (the draft was edited),
 * because the server rejects a reused id that arrives with different input.
 */
export function useRequestId(scope = '') {
  const [state, setState] = useState(() => ({ id: randomUUID(), scope }));
  if (state.scope !== scope) setState({ id: randomUUID(), scope });
  return { id: state.id, renew: () => setState({ id: randomUUID(), scope }) };
}
