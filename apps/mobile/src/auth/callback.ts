export type CallbackParams = { code?: string; error?: string; error_description?: string };
export type CallbackResult = { ok: true } | { ok: false; message: string };
type Exchanger = { auth: { exchangeCodeForSession(code: string): PromiseLike<{ error: { message: string } | null }> } };

const inFlight = new Map<string, Promise<CallbackResult>>();

// A sign-in link carries a one-time code, so the same code must never be exchanged twice
// (React may mount the screen twice in development).
export function completeSignIn(client: Exchanger, params: CallbackParams): Promise<CallbackResult> {
  if (params.error_description || params.error) {
    return Promise.resolve({ ok: false, message: params.error_description ?? 'This sign-in link could not be used.' });
  }
  const code = params.code;
  if (!code) return Promise.resolve({ ok: false, message: 'This sign-in link is incomplete. Request a new one.' });
  let pending = inFlight.get(code);
  if (!pending) {
    pending = Promise.resolve(client.auth.exchangeCodeForSession(code)).then(
      ({ error }): CallbackResult =>
        error
          ? { ok: false, message: 'This sign-in link has expired or was opened on a different device. Request a new one.' }
          : { ok: true },
      (): CallbackResult => ({ ok: false, message: 'Could not reach bubbled. Check your connection and try again.' }),
    );
    inFlight.set(code, pending);
  }
  return pending;
}
