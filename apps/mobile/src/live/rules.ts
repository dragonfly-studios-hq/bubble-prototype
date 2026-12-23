import { schemas, type LiveScope, type LiveSignal } from '@bubble/shared';

export const ALL_SCOPES: readonly LiveScope[] = schemas.liveScope.options;

/** Signals that arrive together (a post with several reactions) trigger one refetch. */
export const COALESCE_MS = 400;

/** Accepts the broadcast payload as delivered, or wrapped once more. Anything else is ignored. */
export function parseSignal(payload: unknown): LiveSignal | null {
  const direct = schemas.liveSignal.safeParse(payload);
  if (direct.success) return direct.data;
  const inner = payload && typeof payload === 'object' ? (payload as { payload?: unknown }).payload : undefined;
  const wrapped = schemas.liveSignal.safeParse(inner);
  return wrapped.success ? wrapped.data : null;
}

/** A signal about another bubble is not for this screen; one with no bubble could be for any. */
export function wants(signal: LiveSignal, scopes: readonly LiveScope[], bubbleId?: string): boolean {
  if (!scopes.includes(signal.scope)) return false;
  return !bubbleId || !signal.bubbleId || signal.bubbleId === bubbleId;
}
